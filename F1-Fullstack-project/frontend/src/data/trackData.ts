import abuDhabi from '../assets/tracks/Abu-Dhabi.png';
import australia from '../assets/tracks/Australia.png';
import austria from '../assets/tracks/Austria.png';
import azerbaijan from '../assets/tracks/Azerbaijan.png';
import bahrain from '../assets/tracks/Bahrain.png';
import belgium from '../assets/tracks/Belgium.png';
import brazil from '../assets/tracks/Brazil.png';
import canada from '../assets/tracks/Canada.png';
import china from '../assets/tracks/China.png';
import greatBritain from '../assets/tracks/Great-Britain.png';
import hungary from '../assets/tracks/Hungary.png';
import imola from '../assets/tracks/Imola.png';
import italy from '../assets/tracks/Italy.png';
import japan from '../assets/tracks/Japan.png';
import lasVegas from '../assets/tracks/LasVegas.png';
import mexico from '../assets/tracks/Mexico.png';
import miami from '../assets/tracks/Miami.png';
import monaco from '../assets/tracks/Monaco.png';
import netherlands from '../assets/tracks/Netherlands.png';
import qatar from '../assets/tracks/Qatar.png';
import saudiArabia from '../assets/tracks/Saudi-Arabia.png';
import singapore from '../assets/tracks/Singapore.png';
import spain from '../assets/tracks/Spain.png';
import usa from '../assets/tracks/Usa.png';

const buildSvgTrackDataUri = (
  pathD: string,
  sfLine: readonly [number, number, number, number],
): string => {
  const [x1, y1, x2, y2] = sfLine;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 350" fill="none">` +
    `<path d="${pathD}" stroke="#ffffff" stroke-width="11" stroke-linejoin="round" stroke-linecap="round"/>` +
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#e10600" stroke-width="7" stroke-linecap="round"/>` +
    `</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
};

// Sourced from official MultiViewer F1 circuit geometry (key 147 Portimão & key 59 Istanbul Park).
const portugal = buildSvgTrackDataUri(
  'M292.7 264.9 L266.0 265.3 L233.1 265.9 L200.3 266.4 L170.4 266.9 L138.1 268.5 L102.9 268.8 L73.9 266.1 L54.9 264.0 L40.5 250.8 L35.0 229.7 L30.0 208.1 L35.6 187.6 L47.6 170.5 L55.4 162.2 L62.6 161.8 L68.1 168.3 L72.2 179.4 L75.6 191.0 L83.2 205.2 L101.6 211.2 L118.9 211.8 L142.1 210.8 L170.0 209.6 L197.4 208.5 L224.7 209.3 L256.0 210.6 L276.9 211.1 L288.6 209.4 L293.1 203.2 L291.1 196.9 L283.3 192.2 L269.9 186.6 L251.1 180.6 L231.4 174.4 L208.8 169.4 L181.4 171.7 L155.9 179.4 L135.4 179.7 L117.7 165.2 L107.0 150.7 L103.0 141.7 L106.9 132.9 L117.8 128.7 L130.0 128.9 L144.9 131.4 L165.6 135.1 L191.9 139.9 L215.8 144.1 L242.2 138.8 L264.8 119.0 L282.3 100.9 L296.3 87.1 L312.7 81.2 L326.0 83.6 L334.2 90.5 L335.9 105.1 L336.4 118.5 L336.2 137.3 L342.3 161.4 L361.1 179.8 L381.1 189.6 L395.0 195.6 L405.5 196.7 L411.4 190.7 L413.4 182.7 L408.5 171.5 L400.6 158.6 L389.8 145.3 L380.8 133.2 L380.8 121.7 L395.4 113.0 L410.0 113.1 L427.3 119.7 L439.1 140.1 L452.2 159.4 L465.8 181.6 L470.0 209.5 L462.0 236.5 L443.9 256.8 L415.1 266.5 L384.3 266.0 L357.7 265.6 L326.2 265.1 L294.9 264.9 Z',
  [292.9, 278.9, 292.5, 250.9],
);

const turkey = buildSvgTrackDataUri(
  'M96.4 268.8 L112.5 272.0 L131.9 275.8 L151.2 279.4 L169.8 283.2 L189.7 288.5 L202.3 290.5 L209.9 285.3 L214.3 273.4 L217.7 258.5 L225.9 245.5 L240.1 236.7 L259.0 232.9 L276.7 232.2 L295.1 234.2 L314.4 239.5 L332.1 247.3 L346.4 253.1 L359.5 248.3 L367.0 236.5 L370.9 225.4 L375.7 219.0 L384.4 220.4 L394.2 226.2 L404.3 230.4 L412.3 226.0 L415.9 215.6 L414.9 203.4 L405.8 190.3 L393.8 176.7 L382.3 163.8 L369.5 149.4 L355.6 134.5 L344.9 122.2 L341.0 112.4 L346.0 104.1 L357.0 101.3 L369.2 103.1 L382.9 111.2 L396.9 121.2 L410.2 130.9 L425.4 141.5 L444.3 143.8 L460.2 137.2 L470.0 121.5 L469.0 101.1 L461.5 84.7 L446.5 74.5 L424.8 71.4 L404.2 69.0 L384.5 67.0 L362.0 64.8 L340.2 61.7 L322.9 59.5 L313.4 60.3 L308.2 69.0 L306.9 81.0 L301.0 92.7 L291.1 105.8 L279.3 120.3 L267.1 134.3 L254.9 147.9 L239.9 164.6 L224.5 180.2 L205.7 188.2 L184.7 190.9 L161.7 193.6 L139.0 196.0 L117.8 198.2 L93.8 200.7 L69.8 202.5 L49.3 204.3 L37.3 205.9 L30.6 210.3 L30.0 215.8 L33.7 220.7 L41.4 225.6 L46.0 230.6 L44.4 236.4 L37.5 246.0 L36.2 254.3 L42.1 259.4 L51.4 261.4 L64.1 263.5 L80.3 266.1 L94.9 268.5 Z',
  [99.1, 255.1, 93.7, 282.6],
);

/**
 * Circuit-name → track-map asset. Keys are matched against a race's
 * `location`, `country` and `name` by `getTrackMap`, so aliases (city,
 * official GP name, country) are all present alongside the canonical name.
 */
export const trackMaps: Record<string, string> = {
  // Abu Dhabi
  "Abu Dhabi": abuDhabi, "Yas Island": abuDhabi, "Yas Marina": abuDhabi, "Abu Dhabi Grand Prix": abuDhabi, "United Arab Emirates": abuDhabi, "UAE": abuDhabi,
  // Australia
  "Australia": australia, "Melbourne": australia, "Australian Grand Prix": australia,
  // Austria
  "Austria": austria, "Spielberg": austria, "Austrian Grand Prix": austria, "Red Bull Ring": austria,
  // Azerbaijan
  "Azerbaijan": azerbaijan, "Baku": azerbaijan, "Azerbaijan Grand Prix": azerbaijan,
  // Bahrain
  "Bahrain": bahrain, "Sakhir": bahrain, "Bahrain Grand Prix": bahrain,
  // Belgium
  "Belgium": belgium, "Spa-Francorchamps": belgium, "Spa": belgium, "Belgian Grand Prix": belgium,
  // Brazil
  "Brazil": brazil, "São Paulo": brazil, "Sao Paulo": brazil, "Interlagos": brazil, "São Paulo Grand Prix": brazil, "Brazilian Grand Prix": brazil,
  // Canada
  "Canada": canada, "Montréal": canada, "Montreal": canada, "Canadian Grand Prix": canada,
  // China
  "China": china, "Shanghai": china, "Chinese Grand Prix": china,
  // Great Britain
  "Great Britain": greatBritain, "Silverstone": greatBritain, "UK": greatBritain, "United Kingdom": greatBritain, "British Grand Prix": greatBritain,
  // Hungary
  "Hungary": hungary, "Budapest": hungary, "Hungaroring": hungary, "Hungarian Grand Prix": hungary,
  // Imola
  "Imola": imola, "Emilia Romagna": imola, "Emilia Romagna Grand Prix": imola,
  // Italy
  "Italy": italy, "Monza": italy, "Italian Grand Prix": italy,
  // Japan
  "Japan": japan, "Suzuka": japan, "Japanese Grand Prix": japan,
  // Las Vegas
  "Las Vegas": lasVegas, "Las Vegas Grand Prix": lasVegas,
  // Mexico
  "Mexico": mexico, "Mexico City": mexico, "Mexico City Grand Prix": mexico, "Mexican Grand Prix": mexico,
  // Miami
  "Miami": miami, "Miami Gardens": miami, "Miami Grand Prix": miami,
  // Monaco
  "Monaco": monaco, "Monte Carlo": monaco, "Monaco Grand Prix": monaco,
  // Netherlands
  "Netherlands": netherlands, "Zandvoort": netherlands, "Dutch Grand Prix": netherlands,
  // Portugal (Portimão / Algarve)
  "Portugal": portugal, "Portimão": portugal, "Portimao": portugal, "Algarve": portugal, "Autódromo Internacional do Algarve": portugal, "Autodromo Internacional do Algarve": portugal, "Algarve International Circuit": portugal, "Portuguese Grand Prix": portugal,
  // Qatar
  "Qatar": qatar, "Lusail": qatar, "Losail": qatar, "Qatar Grand Prix": qatar,
  // Saudi Arabia
  "Saudi Arabia": saudiArabia, "Jeddah": saudiArabia, "Saudi Arabian Grand Prix": saudiArabia,
  // Singapore
  "Singapore": singapore, "Marina Bay": singapore, "Singapore Grand Prix": singapore,
  // Spain (Madrid & Barcelona)
  "Spain": spain, "Barcelona": spain, "Madrid": spain, "Madring": spain, "IFEMA Madring": spain, "Madrid Circuit": spain, "Catalunya": spain, "Spanish Grand Prix": spain, "Barcelona Grand Prix": spain,
  // Turkey (Istanbul Park)
  "Turkey": turkey, "Türkiye": turkey, "Turkiye": turkey, "Istanbul": turkey, "Istanbul Park": turkey, "Intercity Istanbul Park": turkey, "Turkish Grand Prix": turkey,
  // United States
  "United States": usa, "USA": usa, "Austin": usa, "COTA": usa, "United States Grand Prix": usa,
};

/**
 * Circuit-name → ISO 3166-1 alpha-2 country code. Keys mirror `trackMaps`
 * (city, official GP name, country) so `getCountryCode` resolves a flag for
 * the same aliases `getTrackMap` uses; the two utilities always agree.
 */
export const countryCodes: Record<string, string> = {
  // Abu Dhabi
  "Abu Dhabi": "AE", "Yas Island": "AE", "Yas Marina": "AE", "Abu Dhabi Grand Prix": "AE", "United Arab Emirates": "AE", "UAE": "AE",
  // Australia
  "Australia": "AU", "Melbourne": "AU", "Australian Grand Prix": "AU",
  // Austria
  "Austria": "AT", "Spielberg": "AT", "Austrian Grand Prix": "AT", "Red Bull Ring": "AT",
  // Azerbaijan
  "Azerbaijan": "AZ", "Baku": "AZ", "Azerbaijan Grand Prix": "AZ",
  // Bahrain
  "Bahrain": "BH", "Sakhir": "BH", "Bahrain Grand Prix": "BH",
  // Belgium
  "Belgium": "BE", "Spa-Francorchamps": "BE", "Spa": "BE", "Belgian Grand Prix": "BE",
  // Brazil
  "Brazil": "BR", "São Paulo": "BR", "Sao Paulo": "BR", "Interlagos": "BR", "São Paulo Grand Prix": "BR", "Brazilian Grand Prix": "BR",
  // Canada
  "Canada": "CA", "Montréal": "CA", "Montreal": "CA", "Canadian Grand Prix": "CA",
  // China
  "China": "CN", "Shanghai": "CN", "Chinese Grand Prix": "CN",
  // Great Britain
  "Great Britain": "GB", "Silverstone": "GB", "UK": "GB", "United Kingdom": "GB", "British Grand Prix": "GB",
  // Hungary
  "Hungary": "HU", "Budapest": "HU", "Hungaroring": "HU", "Hungarian Grand Prix": "HU",
  // Imola (Emilia Romagna)
  "Imola": "IT", "Emilia Romagna": "IT", "Emilia Romagna Grand Prix": "IT",
  // Italy
  "Italy": "IT", "Monza": "IT", "Italian Grand Prix": "IT",
  // Japan
  "Japan": "JP", "Suzuka": "JP", "Japanese Grand Prix": "JP",
  // Las Vegas
  "Las Vegas": "US", "Las Vegas Grand Prix": "US",
  // Mexico
  "Mexico": "MX", "Mexico City": "MX", "Mexico City Grand Prix": "MX", "Mexican Grand Prix": "MX",
  // Miami
  "Miami": "US", "Miami Gardens": "US", "Miami Grand Prix": "US",
  // Monaco
  "Monaco": "MC", "Monte Carlo": "MC", "Monaco Grand Prix": "MC",
  // Netherlands
  "Netherlands": "NL", "Zandvoort": "NL", "Dutch Grand Prix": "NL",
  // Portugal (Portimão / Algarve)
  "Portugal": "PT", "Portimão": "PT", "Portimao": "PT", "Algarve": "PT", "Autódromo Internacional do Algarve": "PT", "Autodromo Internacional do Algarve": "PT", "Algarve International Circuit": "PT", "Portuguese Grand Prix": "PT",
  // Qatar
  "Qatar": "QA", "Lusail": "QA", "Losail": "QA", "Qatar Grand Prix": "QA",
  // Saudi Arabia
  "Saudi Arabia": "SA", "Jeddah": "SA", "Saudi Arabian Grand Prix": "SA",
  // Singapore
  "Singapore": "SG", "Marina Bay": "SG", "Singapore Grand Prix": "SG",
  // Spain (Madrid & Barcelona)
  "Spain": "ES", "Barcelona": "ES", "Madrid": "ES", "Madring": "ES", "IFEMA Madring": "ES", "Madrid Circuit": "ES", "Catalunya": "ES", "Spanish Grand Prix": "ES", "Barcelona Grand Prix": "ES",
  // Turkey (Istanbul Park)
  "Turkey": "TR", "Türkiye": "TR", "Turkiye": "TR", "Istanbul": "TR", "Istanbul Park": "TR", "Intercity Istanbul Park": "TR", "Turkish Grand Prix": "TR",
  // United States
  "United States": "US", "USA": "US", "Austin": "US", "COTA": "US", "United States Grand Prix": "US",
};

/** The race fields `getTrackMap` matches against; all optional and stringy. */
export interface TrackMapLookup {
  location?: string;
  country?: string;
  name?: string;
  round?: number | string | null;
}

const TRACK_SPONSOR_PHRASES = [
  'qatar airways',
  'etihad airways',
  'gulf air',
  'singapore airlines',
  'crypto com',
  'msc cruises',
  'tag heuer',
  'louis vuitton',
  'aramco',
  'heineken',
  'lenovo',
  'pirelli',
  'rolex',
];

const normaliseTrackKey = (value?: string | null): string =>
  (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const stripTrackSponsors = (normalized: string): string => {
  if (!normalized) return '';
  let padded = ` ${normalized} `;
  for (const phrase of TRACK_SPONSOR_PHRASES) {
    padded = padded.split(` ${phrase} `).join(' ');
  }
  return padded.trim().replace(/\s+/g, ' ') || normalized;
};

const normalizedTrackMapIndex = new Map<string, string>(
  Object.entries(trackMaps).map(([key, img]) => [normaliseTrackKey(key), img]),
);

const normalizedCountryCodeIndex = new Map<string, string>(
  Object.entries(countryCodes).map(([key, code]) => [normaliseTrackKey(key), code]),
);

const fuzzyLookup = (
  table: Record<string, string>,
  fields: string[],
): string | null => {
  for (const rawField of fields) {
    if (!rawField) continue;
    const fieldNorm = stripTrackSponsors(normaliseTrackKey(rawField));
    const fieldLower = rawField.toLowerCase();
    let bestKeyLen = 0;
    let bestValue: string | null = null;
    for (const [key, value] of Object.entries(table)) {
      const kLower = key.toLowerCase();
      if (kLower.length <= 3) continue;
      const kNorm = normaliseTrackKey(key);
      if (
        (kNorm.length > 3 && fieldNorm.includes(kNorm)) ||
        fieldLower.includes(kLower)
      ) {
        if (kNorm.length > bestKeyLen) {
          bestKeyLen = kNorm.length;
          bestValue = value;
        }
      }
    }
    if (bestValue) return bestValue;
  }
  return null;
};

export const getTrackMap = (raceInfo?: TrackMapLookup | null): string | null => {
  if (!raceInfo) return null;
  const location = (raceInfo.location || '').trim();
  const country = (raceInfo.country || '').trim();
  const name = (raceInfo.name || '').trim();

  // Specific venue/event matches ALWAYS precede broad country fallback so multi-venue
  // countries (Miami / Las Vegas / Austin in USA; Madrid / Barcelona in Spain) match accurately.
  if (trackMaps[location]) return trackMaps[location];
  if (trackMaps[name]) return trackMaps[name];

  const locNorm = normaliseTrackKey(location);
  const nameNorm = stripTrackSponsors(normaliseTrackKey(name));
  if (locNorm && normalizedTrackMapIndex.has(locNorm)) {
    return normalizedTrackMapIndex.get(locNorm)!;
  }
  if (nameNorm && normalizedTrackMapIndex.has(nameNorm)) {
    return normalizedTrackMapIndex.get(nameNorm)!;
  }

  const fuzzyVenue = fuzzyLookup(trackMaps, [location, name]);
  if (fuzzyVenue) return fuzzyVenue;

  if (trackMaps[country]) return trackMaps[country];
  const countryNorm = normaliseTrackKey(country);
  if (countryNorm && normalizedTrackMapIndex.has(countryNorm)) {
    return normalizedTrackMapIndex.get(countryNorm)!;
  }

  return fuzzyLookup(trackMaps, [country]);
};

/**
 * Country flag code (ISO 3166-1 alpha-2) for a race. Tries `country`, then
 * `location`, then `name` (exact alias lookup, accent/case-normalized match,
 * then fuzzy "contains" pass for keys > 3 chars) so the flag shown always
 * matches the host country. Returns null when nothing matches.
 */
export const getCountryCode = (raceInfo?: TrackMapLookup | null): string | null => {
  if (!raceInfo) return null;
  const location = (raceInfo.location || '').trim();
  const country = (raceInfo.country || '').trim();
  const name = (raceInfo.name || '').trim();

  if (countryCodes[country]) return countryCodes[country];
  if (countryCodes[location]) return countryCodes[location];
  if (countryCodes[name]) return countryCodes[name];

  const countryNorm = normaliseTrackKey(country);
  const locNorm = normaliseTrackKey(location);
  const nameNorm = stripTrackSponsors(normaliseTrackKey(name));

  if (countryNorm && normalizedCountryCodeIndex.has(countryNorm)) {
    return normalizedCountryCodeIndex.get(countryNorm)!;
  }
  if (locNorm && normalizedCountryCodeIndex.has(locNorm)) {
    return normalizedCountryCodeIndex.get(locNorm)!;
  }
  if (nameNorm && normalizedCountryCodeIndex.has(nameNorm)) {
    return normalizedCountryCodeIndex.get(nameNorm)!;
  }

  return fuzzyLookup(countryCodes, [location, name, country]);
};
