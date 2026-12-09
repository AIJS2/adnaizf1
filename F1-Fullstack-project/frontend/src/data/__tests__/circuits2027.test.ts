import { describe, expect, it } from 'vitest';
import {
  CANONICAL_CIRCUITS,
  getCircuitGeometry,
  getCircuitSvgPath,
  sampleCircuitPosition,
} from '../circuitPaths';
import { getCircuitCorners } from '../circuitCorners';
import { getCircuitSpec, resolveCircuitSpec } from '../circuitSpecs';
import {
  buildOrderedZonePoints,
  computeAeroZoneRenderData,
  getCircuitAeroZones,
} from '../circuitAeroZones';
import { getCountryCode, getTrackMap } from '../trackData';
import { getCornerDetail } from '../cornerDetails';

interface Calendar2027Round {
  round: number;
  name: string;
  location: string;
  country: string;
  expectedGeomName: string;
  expectedCircuitKey: number;
  expectedSpecName: string;
  expectedCountryCode: string;
  expectedCorners: number;
  expectedAeroZones: number;
}

const CALENDAR_2027: Calendar2027Round[] = [
  {
    round: 1,
    name: 'Bahrain Grand Prix',
    location: 'Sakhir',
    country: 'Bahrain',
    expectedGeomName: 'Bahrain International Circuit',
    expectedCircuitKey: 63,
    expectedSpecName: 'Bahrain International Circuit',
    expectedCountryCode: 'BH',
    expectedCorners: 15,
    expectedAeroZones: 3,
  },
  {
    round: 2,
    name: 'Saudi Arabian Grand Prix',
    location: 'Jeddah',
    country: 'Saudi Arabia',
    expectedGeomName: 'Jeddah Corniche Circuit',
    expectedCircuitKey: 149,
    expectedSpecName: 'Jeddah Corniche Circuit',
    expectedCountryCode: 'SA',
    expectedCorners: 27,
    expectedAeroZones: 3,
  },
  {
    round: 3,
    name: 'Australian Grand Prix',
    location: 'Melbourne',
    country: 'Australia',
    expectedGeomName: 'Albert Park Circuit',
    expectedCircuitKey: 10,
    expectedSpecName: 'Albert Park Circuit',
    expectedCountryCode: 'AU',
    expectedCorners: 14,
    expectedAeroZones: 4,
  },
  {
    round: 4,
    name: 'Japanese Grand Prix',
    location: 'Suzuka',
    country: 'Japan',
    expectedGeomName: 'Suzuka Circuit',
    expectedCircuitKey: 46,
    expectedSpecName: 'Suzuka Circuit',
    expectedCountryCode: 'JP',
    expectedCorners: 18,
    expectedAeroZones: 2,
  },
  {
    round: 5,
    name: 'Chinese Grand Prix',
    location: 'Shanghai',
    country: 'China',
    expectedGeomName: 'Shanghai International Circuit',
    expectedCircuitKey: 49,
    expectedSpecName: 'Shanghai International Circuit',
    expectedCountryCode: 'CN',
    expectedCorners: 16,
    expectedAeroZones: 2,
  },
  {
    round: 6,
    name: 'Miami Grand Prix',
    location: 'Miami',
    country: 'United States',
    expectedGeomName: 'Miami International Autodrome',
    expectedCircuitKey: 151,
    expectedSpecName: 'Miami International Autodrome',
    expectedCountryCode: 'US',
    expectedCorners: 19,
    expectedAeroZones: 3,
  },
  {
    round: 7,
    name: 'Canadian Grand Prix',
    location: 'Montreal',
    country: 'Canada',
    expectedGeomName: 'Circuit Gilles Villeneuve',
    expectedCircuitKey: 23,
    expectedSpecName: 'Circuit Gilles-Villeneuve',
    expectedCountryCode: 'CA',
    expectedCorners: 14,
    expectedAeroZones: 3,
  },
  {
    round: 8,
    name: 'Monaco Grand Prix',
    location: 'Monte Carlo',
    country: 'Monaco',
    expectedGeomName: 'Circuit de Monaco',
    expectedCircuitKey: 22,
    expectedSpecName: 'Circuit de Monaco',
    expectedCountryCode: 'MC',
    expectedCorners: 19,
    expectedAeroZones: 1,
  },
  {
    round: 9,
    name: 'Portuguese Grand Prix',
    location: 'Portimão',
    country: 'Portugal',
    expectedGeomName: 'Autódromo Internacional do Algarve',
    expectedCircuitKey: 147,
    expectedSpecName: 'Autódromo Internacional do Algarve',
    expectedCountryCode: 'PT',
    expectedCorners: 15,
    expectedAeroZones: 2,
  },
  {
    round: 10,
    name: 'British Grand Prix',
    location: 'Silverstone',
    country: 'Great Britain',
    expectedGeomName: 'Silverstone Circuit',
    expectedCircuitKey: 2,
    expectedSpecName: 'Silverstone Circuit',
    expectedCountryCode: 'GB',
    expectedCorners: 18,
    expectedAeroZones: 2,
  },
  {
    round: 11,
    name: 'Austrian Grand Prix',
    location: 'Spielberg',
    country: 'Austria',
    expectedGeomName: 'Red Bull Ring',
    expectedCircuitKey: 19,
    expectedSpecName: 'Red Bull Ring',
    expectedCountryCode: 'AT',
    expectedCorners: 10,
    expectedAeroZones: 3,
  },
  {
    round: 12,
    name: 'Belgian Grand Prix',
    location: 'Spa-Francorchamps',
    country: 'Belgium',
    expectedGeomName: 'Circuit de Spa-Francorchamps',
    expectedCircuitKey: 7,
    expectedSpecName: 'Circuit de Spa-Francorchamps',
    expectedCountryCode: 'BE',
    expectedCorners: 19,
    expectedAeroZones: 2,
  },
  {
    round: 13,
    name: 'Hungarian Grand Prix',
    location: 'Budapest',
    country: 'Hungary',
    expectedGeomName: 'Hungaroring',
    expectedCircuitKey: 4,
    expectedSpecName: 'Hungaroring',
    expectedCountryCode: 'HU',
    expectedCorners: 16,
    expectedAeroZones: 2,
  },
  {
    round: 14,
    name: 'Italian Grand Prix',
    location: 'Monza',
    country: 'Italy',
    expectedGeomName: 'Autodromo Nazionale Monza',
    expectedCircuitKey: 39,
    expectedSpecName: 'Autodromo Nazionale Monza',
    expectedCountryCode: 'IT',
    expectedCorners: 11,
    expectedAeroZones: 3,
  },
  {
    round: 15,
    name: 'Spanish Grand Prix',
    location: 'Madrid',
    country: 'Spain',
    expectedGeomName: 'Madrid Circuit',
    expectedCircuitKey: 15,
    expectedSpecName: 'Madrid Circuit',
    expectedCountryCode: 'ES',
    expectedCorners: 0,
    expectedAeroZones: 2,
  },
  {
    round: 16,
    name: 'Azerbaijan Grand Prix',
    location: 'Baku',
    country: 'Azerbaijan',
    expectedGeomName: 'Baku City Circuit',
    expectedCircuitKey: 144,
    expectedSpecName: 'Baku City Circuit',
    expectedCountryCode: 'AZ',
    expectedCorners: 20,
    expectedAeroZones: 2,
  },
  {
    round: 17,
    name: 'Turkish Grand Prix',
    location: 'Istanbul',
    country: 'Türkiye',
    expectedGeomName: 'Istanbul Park',
    expectedCircuitKey: 59,
    expectedSpecName: 'Istanbul Park',
    expectedCountryCode: 'TR',
    expectedCorners: 14,
    expectedAeroZones: 2,
  },
  {
    round: 18,
    name: 'Singapore Grand Prix',
    location: 'Marina Bay',
    country: 'Singapore',
    expectedGeomName: 'Marina Bay Street Circuit',
    expectedCircuitKey: 61,
    expectedSpecName: 'Marina Bay Street Circuit',
    expectedCountryCode: 'SG',
    expectedCorners: 19,
    expectedAeroZones: 4,
  },
  {
    round: 19,
    name: 'United States Grand Prix',
    location: 'Austin',
    country: 'United States',
    expectedGeomName: 'Circuit of the Americas',
    expectedCircuitKey: 9,
    expectedSpecName: 'Circuit of the Americas',
    expectedCountryCode: 'US',
    expectedCorners: 20,
    expectedAeroZones: 2,
  },
  {
    round: 20,
    name: 'Mexico City Grand Prix',
    location: 'Mexico City',
    country: 'Mexico',
    expectedGeomName: 'Autódromo Hermanos Rodríguez',
    expectedCircuitKey: 65,
    expectedSpecName: 'Autódromo Hermanos Rodríguez',
    expectedCountryCode: 'MX',
    expectedCorners: 17,
    expectedAeroZones: 3,
  },
  {
    round: 21,
    name: 'São Paulo Grand Prix',
    location: 'São Paulo',
    country: 'Brazil',
    expectedGeomName: 'Autódromo José Carlos Pace',
    expectedCircuitKey: 14,
    expectedSpecName: 'Autódromo José Carlos Pace',
    expectedCountryCode: 'BR',
    expectedCorners: 15,
    expectedAeroZones: 2,
  },
  {
    round: 22,
    name: 'Las Vegas Grand Prix',
    location: 'Las Vegas',
    country: 'United States',
    expectedGeomName: 'Las Vegas Strip Circuit',
    expectedCircuitKey: 152,
    expectedSpecName: 'Las Vegas Strip Circuit',
    expectedCountryCode: 'US',
    expectedCorners: 17,
    expectedAeroZones: 2,
  },
  {
    round: 23,
    name: 'Qatar Grand Prix',
    location: 'Lusail',
    country: 'Qatar',
    expectedGeomName: 'Losail International Circuit',
    expectedCircuitKey: 150,
    expectedSpecName: 'Lusail International Circuit',
    expectedCountryCode: 'QA',
    expectedCorners: 16,
    expectedAeroZones: 1,
  },
  {
    round: 24,
    name: 'Abu Dhabi Grand Prix',
    location: 'Yas Marina',
    country: 'United Arab Emirates',
    expectedGeomName: 'Yas Marina Circuit',
    expectedCircuitKey: 70,
    expectedSpecName: 'Yas Marina Circuit',
    expectedCountryCode: 'AE',
    expectedCorners: 16,
    expectedAeroZones: 2,
  },
];

describe('2027 FIA Formula 1 Calendar — full 24-round circuit resolution', () => {
  it('contains 24 unique rounds in the official 2027 test schedule and 27 canonical geometries', () => {
    expect(CALENDAR_2027).toHaveLength(24);
    expect(CANONICAL_CIRCUITS).toHaveLength(27);
  });

  it.each(CALENDAR_2027)(
    'R$round $name ($location) resolves geometry, spec, corners, aero zones, track map, and country code without 2026 round collisions',
    (race) => {
      const lookup = {
        round: race.round,
        name: race.name,
        location: race.location,
        country: race.country,
      };

      // 1. Canonical geometry
      const geom = getCircuitGeometry(lookup);
      expect(geom, `geometry for R${race.round} ${race.name}`).not.toBeNull();
      expect(geom!.name).toBe(race.expectedGeomName);
      expect(geom!.circuitKey).toBe(race.expectedCircuitKey);
      expect(geom!.points.length).toBeGreaterThan(200);
      expect(geom!.points[0].d).toBe(0);
      expect(geom!.points[geom!.points.length - 1].d).toBe(1);
      for (let i = 1; i < geom!.points.length; i++) {
        expect(geom!.points[i].d).toBeGreaterThanOrEqual(geom!.points[i - 1].d);
      }
      expect(getCircuitSvgPath(geom!)).toMatch(/^M .+ Z$/);

      // 2. Official FIA specification
      const spec = resolveCircuitSpec(lookup);
      expect(spec.circuitName).toBe(race.expectedSpecName);
      expect(spec.turns).toBeGreaterThan(0);
      expect(spec.laps).toBeGreaterThan(0);
      expect(spec.length).toMatch(/^\d+\.\d{3} km$/);

      // 3. Numbered corners
      const corners = getCircuitCorners(lookup);
      expect(corners).toHaveLength(race.expectedCorners);
      for (let i = 1; i < corners.length; i++) {
        expect(corners[i].d).toBeGreaterThanOrEqual(corners[i - 1].d);
      }

      // 4. Active Aero Straight Mode zones (even if geom carries the 2027 round number!)
      const shiftedGeom = { ...geom!, round: race.round };
      const aeroZones = getCircuitAeroZones(shiftedGeom);
      expect(aeroZones).toHaveLength(race.expectedAeroZones);
      const xs = geom!.points.map((p) => p.x);
      const ys = geom!.points.map((p) => p.y);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      const maxDim = Math.max(Math.max(...xs) - Math.min(...xs), maxY - minY, 1);
      const flipY = (y: number) => maxY + minY - y;
      const sfRaw = sampleCircuitPosition(geom!, 0.002);
      const renderedAero = computeAeroZoneRenderData(shiftedGeom, flipY, maxDim, {
        x: sfRaw.x,
        y: flipY(sfRaw.y),
      });
      expect(renderedAero).toHaveLength(race.expectedAeroZones);
      for (const z of renderedAero) {
        expect(buildOrderedZonePoints(geom!, z.start, z.end).length).toBeGreaterThan(2);
      }

      // 5. Track map asset & ISO alpha-2 country code
      const trackImg = getTrackMap(lookup);
      expect(trackImg, `track map for R${race.round} ${race.name}`).toBeTruthy();
      expect(getCountryCode(lookup)).toBe(race.expectedCountryCode);
    },
  );
});

describe('2027 circuit resolution priority — identity ALWAYS beats legacy numeric round', () => {
  it('resolves R1 Bahrain (never legacy R1 Melbourne) across name, location, circuitKey, and country', () => {
    expect(getCircuitGeometry({ round: 1, name: 'Bahrain Grand Prix', location: 'Sakhir' })?.name).toBe(
      'Bahrain International Circuit',
    );
    expect(getCircuitGeometry({ round: 1, name: 'Bahrain Grand Prix' })?.name).toBe(
      'Bahrain International Circuit',
    );
    expect(getCircuitGeometry({ round: 1, circuitKey: 63 })?.name).toBe(
      'Bahrain International Circuit',
    );
    expect(getCircuitGeometry({ round: 1, country: 'Bahrain' })?.name).toBe(
      'Bahrain International Circuit',
    );

    expect(getCircuitCorners({ round: 1, name: 'Bahrain Grand Prix', location: 'Sakhir' })).toHaveLength(15);
    expect(getCircuitCorners({ round: 1, circuitKey: 63 })).toHaveLength(15);
    expect(getCircuitCorners({ round: 1, country: 'Bahrain' })).toHaveLength(15);

    const bahrainGeom = getCircuitGeometry({ name: 'Bahrain Grand Prix' })!;
    expect(getCircuitAeroZones({ ...bahrainGeom, round: 1, name: 'Bahrain Grand Prix', location: '' })).toHaveLength(3);
  });

  it('resolves R9 Portimão (never legacy R9 Silverstone) across all identity fields', () => {
    expect(getCircuitGeometry({ round: 9, name: 'Portuguese Grand Prix', location: 'Portimão' })?.name).toBe(
      'Autódromo Internacional do Algarve',
    );
    expect(getCircuitGeometry({ round: 9, name: 'Algarve International Circuit' })?.name).toBe(
      'Autódromo Internacional do Algarve',
    );
    expect(getCircuitGeometry({ round: 9, circuitKey: 147 })?.name).toBe(
      'Autódromo Internacional do Algarve',
    );
    expect(getCircuitGeometry({ round: 9, country: 'Portugal' })?.name).toBe(
      'Autódromo Internacional do Algarve',
    );

    expect(getCircuitCorners({ round: 9, location: 'Portimao' })).toHaveLength(15);
    expect(getCircuitCorners({ round: 9, circuitKey: 147 })).toHaveLength(15);
    expect(getCircuitCorners({ round: 9, country: 'Portugal' })).toHaveLength(15);
  });

  it('resolves R15 Madrid / IFEMA Madring (never legacy R15 Baku, never Spa, never Barcelona)', () => {
    expect(
      getCircuitGeometry({ round: 15, name: 'Spanish Grand Prix', location: 'Madrid', country: 'Spain' })?.name,
    ).toBe('Madrid Circuit');
    expect(getCircuitGeometry({ round: 15, name: 'IFEMA Madring' })?.name).toBe('Madrid Circuit');
    expect(getCircuitGeometry({ round: 15, name: 'Spanish Grand Prix' })?.name).toBe('Madrid Circuit');

    // Barcelona still resolves cleanly when Barcelona/Catalunya is specified
    expect(
      getCircuitGeometry({ name: 'Spanish Grand Prix', location: 'Barcelona', country: 'Spain' })?.name,
    ).toBe('Circuit de Barcelona-Catalunya');
    expect(resolveCircuitSpec({ name: 'Spanish Grand Prix', location: 'Madrid', country: 'Spain' }).circuitName).toBe(
      'Madrid Circuit',
    );
    expect(getCircuitSpec('Madrid, Spain').circuitName).toBe('Madrid Circuit');
    expect(getCircuitSpec('IFEMA Madring').circuitName).toBe('Madrid Circuit');
    expect(getCircuitSpec('Spanish Grand Prix').circuitName).toBe('Madrid Circuit');
    expect(getCircuitSpec('Barcelona, Spain').circuitName).toBe('Circuit de Barcelona-Catalunya');

    // Spanish Grand Prix must NEVER falsely match Spa-Francorchamps in cornerDetails
    const spanishTurn1 = getCornerDetail({ name: 'Spanish Grand Prix', location: 'Madrid', country: 'Spain' }, 1);
    expect(spanishTurn1.name).not.toBe('La Source');

    expect(getCountryCode({ name: 'IFEMA Madring', location: 'Madrid', country: 'Spain' })).toBe('ES');
    expect(getTrackMap({ name: 'IFEMA Madring', location: 'Madrid', country: 'Spain' })).toBeTruthy();
  });

  it('resolves R17 Istanbul Park (never legacy R17 Singapore) across Turkey / Türkiye / Istanbul aliases', () => {
    expect(getCircuitGeometry({ round: 17, name: 'Turkish Grand Prix', location: 'Istanbul', country: 'Türkiye' })?.name).toBe(
      'Istanbul Park',
    );
    expect(getCircuitGeometry({ round: 17, circuitKey: 59 })?.name).toBe('Istanbul Park');
    expect(getCircuitGeometry({ round: 17, country: 'Türkiye' })?.name).toBe('Istanbul Park');
    expect(getCircuitGeometry({ round: 17, country: 'Turkey' })?.name).toBe('Istanbul Park');

    expect(getCircuitCorners({ round: 17, location: 'Istanbul' })).toHaveLength(14);
    expect(getCircuitCorners({ round: 17, circuitKey: 59 })).toHaveLength(14);
    expect(getCircuitCorners({ round: 17, country: 'Türkiye' })).toHaveLength(14);
  });

  it('ignores title sponsor country words (e.g. Qatar Airways Australian Grand Prix) and multi-venue US collisions', () => {
    expect(
      getCircuitGeometry({
        round: 3,
        name: 'Formula 1 Qatar Airways Australian Grand Prix 2027',
        country: 'Australia',
      })?.name,
    ).toBe('Albert Park Circuit');
    expect(getCircuitSpec('Formula 1 Qatar Airways Australian Grand Prix 2027').circuitName).toBe(
      'Albert Park Circuit',
    );
    expect(getCircuitSpec('Las Vegas, United States').circuitName).toBe('Las Vegas Strip Circuit');
    expect(
      getTrackMap({
        name: 'Miami Grand Prix',
        location: 'Miami International Autodrome',
        country: 'United States',
      }),
    ).toBe(getTrackMap({ location: 'Miami' }));
    expect(
      getTrackMap({
        name: 'Las Vegas Grand Prix',
        location: 'Las Vegas Boulevard',
        country: 'United States',
      }),
    ).toBe(getTrackMap({ location: 'Las Vegas' }));
  });
});

describe('Returning 2027 circuits — Portimão & Istanbul Park full specs, corners, lore, and track maps', () => {
  it('exposes official FIA specifications for Portimão and Istanbul Park', () => {
    const portimao = resolveCircuitSpec({ location: 'Portimão', country: 'Portugal', name: 'Portuguese Grand Prix' });
    expect(portimao).toMatchObject({
      circuitName: 'Autódromo Internacional do Algarve',
      length: '4.653 km',
      laps: 66,
      turns: 15,
      firstGrandPrix: 2020,
    });

    const istanbul = resolveCircuitSpec({ location: 'Istanbul', country: 'Türkiye', name: 'Turkish Grand Prix' });
    expect(istanbul).toMatchObject({
      circuitName: 'Istanbul Park',
      length: '5.338 km',
      laps: 58,
      turns: 14,
      firstGrandPrix: 2005,
    });
  });

  it('provides curated corner details for all 15 Portimão corners and all 14 Istanbul Park corners including iconic Turn 8', () => {
    for (let turn = 1; turn <= 15; turn++) {
      const detail = getCornerDetail({ name: 'Portuguese Grand Prix', location: 'Portimão' }, turn);
      expect(detail.number).toBe(turn);
      expect(detail.description.length).toBeGreaterThan(20);
      expect(detail.gear).toBeTruthy();
    }
    expect(getCornerDetail({ location: 'Portimão' }, 1).isIconic).toBe(true);
    expect(getCornerDetail({ location: 'Portimão' }, 5).name).toContain('Torre VIP');
    expect(getCornerDetail({ location: 'Portimão' }, 15).name).toContain('Galp');

    for (let turn = 1; turn <= 14; turn++) {
      const detail = getCornerDetail({ name: 'Turkish Grand Prix', location: 'Istanbul', country: 'Türkiye' }, turn);
      expect(detail.number).toBe(turn);
      expect(detail.description.length).toBeGreaterThan(20);
      expect(detail.gear).toBeTruthy();
    }
    const turn8 = getCornerDetail({ location: 'Istanbul' }, 8);
    expect(turn8.isIconic).toBe(true);
    expect(turn8.name).toContain('Turn 8');
    expect(turn8.description.toLowerCase()).toContain('four-apex');
  });

  it('resolves distinct track maps and country codes for Portugal (PT) and Türkiye (TR)', () => {
    const ptMap = getTrackMap({ location: 'Portimão', country: 'Portugal' });
    const trMap = getTrackMap({ location: 'Istanbul', country: 'Türkiye' });
    const esMap = getTrackMap({ location: 'Madrid', country: 'Spain' });

    expect(ptMap).toMatch(/^data:image\/svg\+xml/);
    expect(trMap).toMatch(/^data:image\/svg\+xml/);
    expect(ptMap).not.toBe(trMap);
    expect(ptMap).not.toBe(esMap);

    for (const lookup of [
      { country: 'Portugal' },
      { location: 'Portimão' },
      { location: 'Portimao' },
      { location: 'Algarve' },
      { name: 'Portuguese Grand Prix' },
    ]) {
      expect(getCountryCode(lookup)).toBe('PT');
      expect(getTrackMap(lookup)).toBe(ptMap);
    }

    for (const lookup of [
      { country: 'Turkey' },
      { country: 'Türkiye' },
      { country: 'Turkiye' },
      { location: 'Istanbul' },
      { name: 'Istanbul Park' },
      { name: 'Turkish Grand Prix' },
    ]) {
      expect(getCountryCode(lookup)).toBe('TR');
      expect(getTrackMap(lookup)).toBe(trMap);
    }
  });
});
