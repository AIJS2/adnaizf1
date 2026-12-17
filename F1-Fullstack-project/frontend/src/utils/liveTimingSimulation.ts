import type {
  LiveTimingCircuit,
  LiveTimingData,
  LiveTimingLine,
  LiveTimingMessage,
  LiveTimingStint,
  LiveTimingWeather,
} from '../types/f1';
import { getCircuitGeometry } from '../data/circuitPaths';
import { buildPreviewCircuit } from './liveCircuit';

export interface SimDriverConfig {
  number: string;
  code: string;
  name: string;
  team: string;
  teamColor: string;
  baseLapSeconds: number;
}

export const SIMULATION_DRIVERS_GRID: SimDriverConfig[] = [
  { number: '4', code: 'NOR', name: 'Lando Norris', team: 'McLaren', teamColor: '#F47600', baseLapSeconds: 72.10 },
  { number: '3', code: 'VER', name: 'Max Verstappen', team: 'Red Bull Racing', teamColor: '#3671C6', baseLapSeconds: 72.14 },
  { number: '16', code: 'LEC', name: 'Charles Leclerc', team: 'Ferrari', teamColor: '#E8002D', baseLapSeconds: 72.20 },
  { number: '81', code: 'PIA', name: 'Oscar Piastri', team: 'McLaren', teamColor: '#F47600', baseLapSeconds: 72.26 },
  { number: '44', code: 'HAM', name: 'Lewis Hamilton', team: 'Ferrari', teamColor: '#E8002D', baseLapSeconds: 72.32 },
  { number: '63', code: 'RUS', name: 'George Russell', team: 'Mercedes', teamColor: '#27F4D2', baseLapSeconds: 72.38 },
  { number: '12', code: 'ANT', name: 'Kimi Antonelli', team: 'Mercedes', teamColor: '#27F4D2', baseLapSeconds: 72.44 },
  { number: '6', code: 'HAD', name: 'Isack Hadjar', team: 'Red Bull Racing', teamColor: '#3671C6', baseLapSeconds: 72.50 },
  { number: '55', code: 'SAI', name: 'Carlos Sainz', team: 'Williams', teamColor: '#64C4FF', baseLapSeconds: 72.58 },
  { number: '14', code: 'ALO', name: 'Fernando Alonso', team: 'Aston Martin', teamColor: '#229971', baseLapSeconds: 72.65 },
  { number: '23', code: 'ALB', name: 'Alexander Albon', team: 'Williams', teamColor: '#64C4FF', baseLapSeconds: 72.72 },
  { number: '27', code: 'HUL', name: 'Nico Hulkenberg', team: 'Audi', teamColor: '#52E252', baseLapSeconds: 72.79 },
  { number: '10', code: 'GAS', name: 'Pierre Gasly', team: 'Alpine', teamColor: '#FF87BC', baseLapSeconds: 72.86 },
  { number: '30', code: 'LAW', name: 'Liam Lawson', team: 'Racing Bulls', teamColor: '#6692FF', baseLapSeconds: 72.93 },
  { number: '50', code: 'CAM', name: 'Rafael Camara', team: 'Haas F1 Team', teamColor: '#B6BABD', baseLapSeconds: 73.00 },
  { number: '87', code: 'BEA', name: 'Oliver Bearman', team: 'Haas F1 Team', teamColor: '#B6BABD', baseLapSeconds: 73.07 },
  { number: '18', code: 'STR', name: 'Lance Stroll', team: 'Aston Martin', teamColor: '#229971', baseLapSeconds: 73.14 },
  { number: '41', code: 'LIN', name: 'Arvid Lindblad', team: 'Racing Bulls', teamColor: '#6692FF', baseLapSeconds: 73.21 },
  { number: '43', code: 'COL', name: 'Franco Colapinto', team: 'Alpine', teamColor: '#FF87BC', baseLapSeconds: 73.28 },
  { number: '5', code: 'BOR', name: 'Gabriel Bortoleto', team: 'Audi', teamColor: '#52E252', baseLapSeconds: 73.35 },
  { number: '11', code: 'PER', name: 'Sergio Perez', team: 'Cadillac', teamColor: '#C0C0C0', baseLapSeconds: 73.42 },
  { number: '77', code: 'BOT', name: 'Valtteri Bottas', team: 'Cadillac', teamColor: '#C0C0C0', baseLapSeconds: 73.49 },
];

export interface SimulationStateOptions {
  circuit?: LiveTimingCircuit | null;
  startingLap?: number;
  totalLaps?: number;
}

export function formatLapTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '-';
  const mins = Math.floor(seconds / 60);
  const remSecs = (seconds % 60).toFixed(3).padStart(6, '0');
  return `${mins}:${remSecs}`;
}

export function formatSector(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '-';
  return seconds.toFixed(3);
}

function compoundNameFromCode(code: string): string {
  if (code === 'S') return 'SOFT';
  if (code === 'M') return 'MEDIUM';
  if (code === 'H') return 'HARD';
  if (code === 'I') return 'INTERMEDIATE';
  if (code === 'W') return 'WET';
  return 'MEDIUM';
}

export function createInitialSimulation(options: SimulationStateOptions = {}): LiveTimingData {
  const currentLap = options.startingLap ?? 42;
  const totalLaps = options.totalLaps ?? 71;

  const lines: LiveTimingLine[] = SIMULATION_DRIVERS_GRID.map((drv, idx) => {
    const progress = Math.max(0.02, 0.88 - idx * 0.042);
    const gapSec = idx === 0 ? 0 : idx * 1.35 + (idx > 3 ? idx * 0.4 : 0);

    const s1 = 18.2 + idx * 0.08 + Math.sin(idx) * 0.05;
    const s2 = 34.5 + idx * 0.12 + Math.cos(idx) * 0.06;
    const s3 = 19.4 + idx * 0.06;
    const lapTimeSec = s1 + s2 + s3;
    const bestLapSec = lapTimeSec - 0.22;

    const tyreCode = idx % 3 === 0 ? 'H' : idx % 2 === 0 ? 'M' : 'S';
    const firstCode = tyreCode === 'H' ? 'M' : 'S';
    const currentAge = 14 + (idx % 8);
    const firstLaps = Math.max(12, currentLap - currentAge);
    const gridPos = ((idx + 2) % SIMULATION_DRIVERS_GRID.length) + 1;

    const stints: LiveTimingStint[] = [
      { tyre: firstCode, compound: compoundNameFromCode(firstCode), laps: firstLaps, new: true },
      { tyre: tyreCode, compound: compoundNameFromCode(tyreCode), laps: currentAge, new: idx % 4 !== 3 },
    ];

    return {
      position: idx + 1,
      driver: drv.code,
      full_name: drv.name,
      racing_number: drv.number,
      team: drv.team,
      team_color: drv.teamColor,
      grid_pos: gridPos,
      pos_change: gridPos - (idx + 1),
      laps_completed: currentLap,
      status: 'TRACK',
      gap: idx === 0 ? 'LEADER' : `+${gapSec.toFixed(3)}`,
      interval: idx === 0 ? '-' : `+${(idx === 1 ? gapSec : 1.35 + Math.cos(idx) * 0.2).toFixed(3)}`,
      catching: idx > 0 && idx % 3 === 1,
      lastLap: formatLapTime(lapTimeSec),
      lap_color: idx === 0 ? 'purple' : idx < 4 ? 'green' : 'yellow',
      best_lap: formatLapTime(bestLapSec),
      best_lap_color: idx === 0 ? 'purple' : 'green',
      speed_trap: 334 - idx * 2,
      sector1: formatSector(s1),
      s1_color: idx === 0 ? 'purple' : idx < 3 ? 'green' : 'yellow',
      s1_segments: idx === 0 ? ['purple', 'green', 'purple', 'green'] : ['green', 'yellow', 'green', 'yellow'],
      sector2: formatSector(s2),
      s2_color: idx === 1 ? 'purple' : idx < 5 ? 'green' : 'yellow',
      s2_segments: idx === 1 ? ['purple', 'purple', 'green', 'purple'] : ['yellow', 'green', 'yellow', 'yellow'],
      sector3: formatSector(s3),
      s3_color: idx === 2 ? 'purple' : 'yellow',
      s3_segments: idx === 2 ? ['green', 'purple', 'purple'] : ['yellow', 'yellow', 'green'],
      pits: 1,
      tyre: tyreCode,
      tyre_compound: compoundNameFromCode(tyreCode),
      tyre_age: currentAge,
      tyre_new: idx % 4 !== 3,
      stints,
      gap_seconds: gapSec,
      progress,
    };
  });

  const weather: LiveTimingWeather = {
    air: '24.6°C',
    track: '39.2°C',
    humidity: '54%',
    rain: 'DRY',
    rainfall: false,
    wind_speed: '2.8 m/s',
    wind_kph: '10.1 km/h',
    wind_direction: '145° SE',
    pressure: '928.4 hPa',
  };

  const messages: LiveTimingMessage[] = [
    { time: '14:55:04', msg: 'ACTIVE AERO STRAIGHT MODE ENABLED', type: 'system' },
    { time: '14:48:22', msg: 'CAR 4 (NOR) - LAP TIME 1:12.115 DELETED - TRACK LIMITS TURN 4', type: 'system' },
    { time: '14:38:15', msg: 'PIT LANE INCIDENT NOTED - NO FURTHER INVESTIGATION', type: 'pit' },
    { time: '14:30:00', msg: 'GREEN LIGHT - PIT EXIT OPEN', type: 'flag' },
  ];

  // Lap times and the 71-lap distance model Interlagos, so draw that layout.
  const fallbackGeom = getCircuitGeometry({ round: 20, location: 'São Paulo', circuitKey: 14 });
  const resolvedCircuit = options.circuit ?? (fallbackGeom ? buildPreviewCircuit(fallbackGeom) : null);

  return {
    lines,
    trackStatus: 'GREEN',
    weather,
    messages,
    radio: [],
    status: 'live',
    isLiveSession: true,
    session_state: 'live',
    session_title: `${new Date().getFullYear()} Brazilian Grand Prix - LIVE SIMULATION`,
    circuit: resolvedCircuit,
    lap: currentLap,
    total_laps: totalLaps,
    clock: {
      utc: new Date().toISOString(),
      remaining: '00:46:20',
      extrapolating: true,
    },
    last_session: null,
  };
}

export interface SimulationTickOptions {
  safetyCar?: boolean;
  rain?: boolean;
  speedMultiplier?: number;
}

export function tickSimulation(
  prev: LiveTimingData,
  deltaSeconds: number,
  options: SimulationTickOptions = {},
): LiveTimingData {
  const { safetyCar = false, rain = false, speedMultiplier = 1 } = options;

  const currentLap = prev.lap ?? 42;
  const totalLaps = prev.total_laps ?? 71;
  let newLap = currentLap;

  const trackStatus = safetyCar ? 'SC' : 'GREEN';

  const weather: LiveTimingWeather = {
    ...prev.weather,
    rain: rain ? 'WET' : 'DRY',
    rainfall: rain,
    humidity: rain ? '88%' : '54%',
    track: rain ? '25.4°C' : '39.2°C',
    air: rain ? '20.8°C' : '24.6°C',
    wind_speed: rain ? '5.4 m/s' : '2.8 m/s',
    wind_direction: rain ? '210° SW' : '145° SE',
    pressure: rain ? '924.1 hPa' : '928.4 hPa',
  };

  const speedScale = (safetyCar ? 0.42 : rain ? 0.85 : 1.0) * speedMultiplier;

  const updatedLines = prev.lines.map((line, idx) => {
    const config = SIMULATION_DRIVERS_GRID.find((d) => d.code === line.driver) ?? {
      baseLapSeconds: 72.5 + idx * 0.08,
    };

    const isPitting = line.status === 'PIT';
    let newStatus = line.status;
    let pits = line.pits;
    let tyre = line.tyre ?? 'M';
    let tyreCompound = line.tyre_compound ?? compoundNameFromCode(tyre);
    let tyreAge = Number(line.tyre_age) || 0;
    let stints = line.stints ? [...line.stints] : [{ tyre, compound: tyreCompound, laps: tyreAge, new: true }];
    let lapsCompleted = line.laps_completed ?? currentLap;

    const baseProgressDelta = (1 / config.baseLapSeconds) * deltaSeconds * speedScale;
    let progress = (line.progress ?? 0) + (isPitting ? baseProgressDelta * 0.35 : baseProgressDelta);

    let lastLap = line.lastLap;
    let s1 = line.sector1;
    let s2 = line.sector2;
    let s3 = line.sector3;
    let s1_color = line.s1_color;
    let s2_color = line.s2_color;
    let s3_color = line.s3_color;
    let lap_color = line.lap_color;

    if (progress >= 1.0) {
      progress = progress - 1.0;
      lapsCompleted += 1;
      tyreAge += 1;
      if (stints.length > 0) {
        const lastIdx = stints.length - 1;
        stints[lastIdx] = { ...stints[lastIdx], laps: tyreAge };
      }

      if (lapsCompleted > newLap && newLap < totalLaps) {
        newLap = Math.min(totalLaps, lapsCompleted);
      }

      if (isPitting) {
        newStatus = 'TRACK';
      }

      if (!safetyCar && tyreAge >= 28 && !isPitting) {
        newStatus = 'PIT';
        pits += 1;
        tyreAge = 0;
        tyre = rain ? 'I' : tyre === 'M' ? 'H' : 'M';
        tyreCompound = compoundNameFromCode(tyre);
        stints = [...stints, { tyre, compound: tyreCompound, laps: 0, new: true }];
      }

      const rainDelta = rain ? 5.2 : 0;
      const microVar = Math.sin(idx + (lapsCompleted % 10)) * 0.12;
      const s1Val = 18.1 + idx * 0.06 + microVar + rainDelta * 0.25;
      const s2Val = 34.3 + idx * 0.09 + microVar + rainDelta * 0.5;
      const s3Val = 19.2 + idx * 0.05 + rainDelta * 0.25;
      const totalSec = s1Val + s2Val + s3Val;

      s1 = formatSector(s1Val);
      s2 = formatSector(s2Val);
      s3 = formatSector(s3Val);
      lastLap = formatLapTime(totalSec);

      s1_color = idx === 0 ? 'purple' : idx < 4 ? 'green' : 'yellow';
      s2_color = idx === 1 ? 'purple' : idx < 5 ? 'green' : 'yellow';
      s3_color = idx === 2 ? 'purple' : 'yellow';
      lap_color = idx === 0 ? 'purple' : idx < 3 ? 'green' : 'yellow';
    }

    return {
      ...line,
      laps_completed: lapsCompleted,
      status: newStatus,
      progress: Math.max(0, Math.min(progress, 0.999)),
      tyre,
      tyre_compound: tyreCompound,
      tyre_age: tyreAge,
      stints,
      pits,
      lastLap,
      sector1: s1,
      sector2: s2,
      sector3: s3,
      s1_color,
      s2_color,
      s3_color,
      lap_color,
    };
  });

  // Sort by TOTAL race distance (laps_completed + progress) so crossing the finish line never scrambles positions!
  const sorted = [...updatedLines].sort((a, b) => {
    const distA = (a.laps_completed ?? currentLap) + (a.progress ?? 0);
    const distB = (b.laps_completed ?? currentLap) + (b.progress ?? 0);
    return distB - distA;
  });
  const leaderDist = (sorted[0]?.laps_completed ?? currentLap) + (sorted[0]?.progress ?? 0);

  const finalLines: LiveTimingLine[] = sorted.map((line, idx) => {
    const pos = idx + 1;
    let gapStr = 'LEADER';
    let intervalStr = '-';
    let gapSec = 0;
    let catching = false;

    if (idx > 0) {
      const prevLine = sorted[idx - 1];
      const lineDist = (line.laps_completed ?? currentLap) + (line.progress ?? 0);
      const prevDist = (prevLine.laps_completed ?? currentLap) + (prevLine.progress ?? 0);

      gapSec = Math.max(0.05, (leaderDist - lineDist) * 72.2);
      const intSec = Math.max(0.05, (prevDist - lineDist) * 72.2);
      catching = intSec < 1.0;

      gapStr = gapSec >= 72.2 ? `+${Math.floor(gapSec / 72.2)} LAP` : `+${gapSec.toFixed(3)}`;
      intervalStr = `+${intSec.toFixed(3)}`;
    }

    return {
      ...line,
      position: pos,
      pos_change: line.grid_pos ? line.grid_pos - pos : line.pos_change,
      gap: gapStr,
      interval: intervalStr,
      catching,
      gap_seconds: gapSec,
    };
  });

  let messages = prev.messages;
  const wasSafetyCar = prev.trackStatus === 'SC' || prev.trackStatus === '4';
  if (safetyCar && !wasSafetyCar) {
    const timeStr = new Date().toTimeString().split(' ')[0];
    messages = [
      { time: timeStr, msg: 'SAFETY CAR DEPLOYED - REDUCE SPEED', type: 'flag' },
      ...messages.slice(0, 15),
    ];
  } else if (!safetyCar && wasSafetyCar) {
    const timeStr = new Date().toTimeString().split(' ')[0];
    messages = [
      { time: timeStr, msg: 'SAFETY CAR IN THIS LAP - TRACK CLEAR - GREEN FLAG', type: 'flag' },
      ...messages.slice(0, 15),
    ];
  }

  return {
    ...prev,
    lines: finalLines,
    trackStatus,
    weather,
    messages,
    lap: newLap,
  };
}
