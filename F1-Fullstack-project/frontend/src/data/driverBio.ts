import { resolveDriverCode } from './teamData';

export interface DriverBioInfo {
  code: string;
  countryCode: string;
  nationality: string;
  birthDate: string; // YYYY-MM-DD
  debutYear: number;
  worldTitles: number;
  number: number;
}

export const DRIVER_BIOS: Record<string, DriverBioInfo> = {
  ANT: { code: 'ANT', countryCode: 'IT', nationality: 'Italian', birthDate: '2006-08-25', debutYear: 2025, worldTitles: 1, number: 12 },
  RUS: { code: 'RUS', countryCode: 'GB', nationality: 'British', birthDate: '1998-02-15', debutYear: 2019, worldTitles: 0, number: 63 },
  VER: { code: 'VER', countryCode: 'NL', nationality: 'Dutch', birthDate: '1997-09-30', debutYear: 2015, worldTitles: 4, number: 3 },
  HAD: { code: 'HAD', countryCode: 'FR', nationality: 'French', birthDate: '2004-09-28', debutYear: 2025, worldTitles: 0, number: 6 },
  LEC: { code: 'LEC', countryCode: 'MC', nationality: 'Monégasque', birthDate: '1997-10-16', debutYear: 2018, worldTitles: 0, number: 16 },
  HAM: { code: 'HAM', countryCode: 'GB', nationality: 'British', birthDate: '1985-01-07', debutYear: 2007, worldTitles: 7, number: 44 },
  NOR: { code: 'NOR', countryCode: 'GB', nationality: 'British', birthDate: '1999-11-13', debutYear: 2019, worldTitles: 1, number: 4 },
  PIA: { code: 'PIA', countryCode: 'AU', nationality: 'Australian', birthDate: '2001-04-06', debutYear: 2023, worldTitles: 0, number: 81 },
  ALO: { code: 'ALO', countryCode: 'ES', nationality: 'Spanish', birthDate: '1981-07-29', debutYear: 2001, worldTitles: 2, number: 14 },
  STR: { code: 'STR', countryCode: 'CA', nationality: 'Canadian', birthDate: '1998-10-29', debutYear: 2017, worldTitles: 0, number: 18 },
  GAS: { code: 'GAS', countryCode: 'FR', nationality: 'French', birthDate: '1996-02-07', debutYear: 2017, worldTitles: 0, number: 10 },
  COL: { code: 'COL', countryCode: 'AR', nationality: 'Argentine', birthDate: '2003-05-27', debutYear: 2024, worldTitles: 0, number: 43 },
  ALB: { code: 'ALB', countryCode: 'TH', nationality: 'Thai', birthDate: '1996-03-23', debutYear: 2019, worldTitles: 0, number: 23 },
  SAI: { code: 'SAI', countryCode: 'ES', nationality: 'Spanish', birthDate: '1994-09-01', debutYear: 2015, worldTitles: 0, number: 55 },
  LAW: { code: 'LAW', countryCode: 'NZ', nationality: 'New Zealander', birthDate: '2002-02-11', debutYear: 2023, worldTitles: 0, number: 30 },
  LIN: { code: 'LIN', countryCode: 'GB', nationality: 'British', birthDate: '2007-08-08', debutYear: 2026, worldTitles: 0, number: 41 },
  TSU: { code: 'TSU', countryCode: 'JP', nationality: 'Japanese', birthDate: '2000-05-11', debutYear: 2021, worldTitles: 0, number: 22 },
  BEA: { code: 'BEA', countryCode: 'GB', nationality: 'British', birthDate: '2005-05-08', debutYear: 2024, worldTitles: 0, number: 87 },
  CAM: { code: 'CAM', countryCode: 'BR', nationality: 'Brazilian', birthDate: '2005-05-05', debutYear: 2026, worldTitles: 0, number: 51 },
  OCO: { code: 'OCO', countryCode: 'FR', nationality: 'French', birthDate: '1996-09-17', debutYear: 2016, worldTitles: 0, number: 31 },
  HIR: { code: 'HIR', countryCode: 'JP', nationality: 'Japanese', birthDate: '1994-03-07', debutYear: 2026, worldTitles: 0, number: 50 },
  HUL: { code: 'HUL', countryCode: 'DE', nationality: 'German', birthDate: '1987-08-19', debutYear: 2010, worldTitles: 0, number: 27 },
  BOR: { code: 'BOR', countryCode: 'BR', nationality: 'Brazilian', birthDate: '2004-10-14', debutYear: 2025, worldTitles: 0, number: 5 },
  PER: { code: 'PER', countryCode: 'MX', nationality: 'Mexican', birthDate: '1990-01-26', debutYear: 2011, worldTitles: 0, number: 11 },
  BOT: { code: 'BOT', countryCode: 'FI', nationality: 'Finnish', birthDate: '1989-08-28', debutYear: 2013, worldTitles: 0, number: 77 },
};

/** Backward-compatible alias for season-agnostic DRIVER_BIOS. */
export const DRIVER_BIOS_2026: Record<string, DriverBioInfo> = DRIVER_BIOS;

export function getDriverBio(codeOrName?: string | null): DriverBioInfo | null {
  const code = resolveDriverCode(codeOrName);
  if (!code) return null;
  return DRIVER_BIOS[code] ?? null;
}

export function calculateAge(birthDate: string, now: Date = new Date()): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  let age = now.getUTCFullYear() - year;
  const curMonth = now.getUTCMonth();
  const curDay = now.getUTCDate();
  if (curMonth < month || (curMonth === month && curDay < day)) {
    age -= 1;
  }
  return age >= 0 ? age : null;
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatBirthDate(birthDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate.trim());
  if (!match) return birthDate;
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const monthName = SHORT_MONTHS[monthIdx];
  if (!monthName) return birthDate;
  return `${day} ${monthName} ${year}`;
}

export function formatOrdinal(value?: number | string | null): string {
  if (value === null || value === undefined || value === '') return '-';
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return '-';
  const intVal = Math.trunc(num);
  const mod100 = intVal % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${intVal}th`;
  switch (intVal % 10) {
    case 1:
      return `${intVal}st`;
    case 2:
      return `${intVal}nd`;
    case 3:
      return `${intVal}rd`;
    default:
      return `${intVal}th`;
  }
}

export function splitDriverName(fullName?: string | null): { firstName: string; lastName: string } {
  const cleaned = String(fullName ?? '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return { firstName: '', lastName: '' };
  const parts = cleaned.split(' ');
  if (parts.length === 1) return { firstName: '', lastName: parts[0] };
  const lastName = parts[parts.length - 1];
  const firstName = parts.slice(0, -1).join(' ');
  return { firstName, lastName };
}
