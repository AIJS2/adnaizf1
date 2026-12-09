// Official FIA Formula 1 Circuit Specifications for calendar venues.
// Updated for 2026+ Active Aero Era Regulations: DRS abolished, replaced by Active Aerodynamics
// (Straight Mode / Cornering Mode) and Manual Override Mode (MOM) electrical boost.
export interface CircuitSpec {
  circuitName: string;
  length: string;          // e.g. "4.304 km"
  turns: number;           // e.g. 17
  laps: number;            // e.g. 71
  raceDistance: string;    // e.g. "305.35 km"
  activeAeroZones: number; // FIA designated straight-line Active Aero (Straight Mode) zones
  drsZones?: number;       // Legacy pre-2026 DRS zones for historical reference
  lapRecord?: string;      // e.g. "1:17.774"
  firstGrandPrix?: number; // Inaugural Formula 1 World Championship GP year
}

export const CIRCUIT_SPECS: Record<string, CircuitSpec> = {
  // Mexico City
  "mexico": {
    circuitName: "Autódromo Hermanos Rodríguez",
    length: "4.304 km",
    turns: 17,
    laps: 71,
    raceDistance: "305.35 km",
    activeAeroZones: 3,
    drsZones: 3,
    lapRecord: "1:17.774",
  },
  // Australia
  "australia": {
    circuitName: "Albert Park Circuit",
    length: "5.278 km",
    turns: 14,
    laps: 58,
    raceDistance: "306.12 km",
    activeAeroZones: 4,
    drsZones: 4,
    lapRecord: "1:19.813",
  },
  // China
  "china": {
    circuitName: "Shanghai International Circuit",
    length: "5.451 km",
    turns: 16,
    laps: 56,
    raceDistance: "305.07 km",
    activeAeroZones: 2,
    drsZones: 2,
    lapRecord: "1:32.238",
  },
  // Japan
  "japan": {
    circuitName: "Suzuka Circuit",
    length: "5.807 km",
    turns: 18,
    laps: 53,
    raceDistance: "307.47 km",
    activeAeroZones: 2,
    drsZones: 1,
    lapRecord: "1:30.983",
  },
  // Bahrain
  "bahrain": {
    circuitName: "Bahrain International Circuit",
    length: "5.412 km",
    turns: 15,
    laps: 57,
    raceDistance: "308.24 km",
    activeAeroZones: 3,
    drsZones: 3,
    lapRecord: "1:31.447",
  },
  // Saudi Arabia
  "saudi": {
    circuitName: "Jeddah Corniche Circuit",
    length: "6.174 km",
    turns: 27,
    laps: 50,
    raceDistance: "308.45 km",
    activeAeroZones: 3,
    drsZones: 3,
    lapRecord: "1:30.734",
  },
  // Miami
  "miami": {
    circuitName: "Miami International Autodrome",
    length: "5.412 km",
    turns: 19,
    laps: 57,
    raceDistance: "308.33 km",
    activeAeroZones: 3,
    drsZones: 3,
    lapRecord: "1:29.708",
  },
  // Imola
  "imola": {
    circuitName: "Autodromo Enzo e Dino Ferrari",
    length: "4.909 km",
    turns: 19,
    laps: 63,
    raceDistance: "309.05 km",
    activeAeroZones: 1,
    drsZones: 1,
    lapRecord: "1:15.484",
  },
  // Monaco
  "monaco": {
    circuitName: "Circuit de Monaco",
    length: "3.337 km",
    turns: 19,
    laps: 78,
    raceDistance: "260.29 km",
    activeAeroZones: 1,
    drsZones: 1,
    lapRecord: "1:12.909",
  },
  // Canada
  "canada": {
    circuitName: "Circuit Gilles-Villeneuve",
    length: "4.361 km",
    turns: 14,
    laps: 70,
    raceDistance: "305.27 km",
    activeAeroZones: 3,
    drsZones: 3,
    lapRecord: "1:13.078",
  },
  // Spain
  "spain": {
    circuitName: "Circuit de Barcelona-Catalunya",
    length: "4.657 km",
    turns: 14,
    laps: 66,
    raceDistance: "307.24 km",
    activeAeroZones: 2,
    drsZones: 2,
    lapRecord: "1:16.330",
  },
  // Austria
  "austria": {
    circuitName: "Red Bull Ring",
    length: "4.318 km",
    turns: 10,
    laps: 71,
    raceDistance: "306.45 km",
    activeAeroZones: 3,
    drsZones: 3,
    lapRecord: "1:05.619",
  },
  // Great Britain
  "britain": {
    circuitName: "Silverstone Circuit",
    length: "5.891 km",
    turns: 18,
    laps: 52,
    raceDistance: "306.20 km",
    activeAeroZones: 2,
    drsZones: 2,
    lapRecord: "1:27.097",
  },
  // Hungary
  "hungary": {
    circuitName: "Hungaroring",
    length: "4.381 km",
    turns: 14,
    laps: 70,
    raceDistance: "306.63 km",
    activeAeroZones: 2,
    drsZones: 2,
    lapRecord: "1:16.627",
  },
  // Belgium
  "belgium": {
    circuitName: "Circuit de Spa-Francorchamps",
    length: "7.004 km",
    turns: 19,
    laps: 44,
    raceDistance: "308.05 km",
    activeAeroZones: 2,
    drsZones: 2,
    lapRecord: "1:44.701",
  },
  // Netherlands
  "netherlands": {
    circuitName: "Circuit Zandvoort",
    length: "4.259 km",
    turns: 14,
    laps: 72,
    raceDistance: "306.59 km",
    activeAeroZones: 2,
    drsZones: 2,
    lapRecord: "1:11.097",
  },
  // Italy / Monza
  "monza": {
    circuitName: "Autodromo Nazionale Monza",
    length: "5.793 km",
    turns: 11,
    laps: 53,
    raceDistance: "306.72 km",
    activeAeroZones: 3,
    drsZones: 2,
    lapRecord: "1:21.046",
  },
  // Madrid
  "madrid": {
    circuitName: "Madrid Circuit",
    length: "5.470 km",
    turns: 20,
    laps: 57,
    raceDistance: "311.79 km",
    activeAeroZones: 2,
    drsZones: 2,
    lapRecord: "TBA",
    firstGrandPrix: 2026,
  },
  // Azerbaijan
  "azerbaijan": {
    circuitName: "Baku City Circuit",
    length: "6.003 km",
    turns: 20,
    laps: 51,
    raceDistance: "306.05 km",
    activeAeroZones: 2,
    drsZones: 2,
    lapRecord: "1:43.009",
  },
  // Singapore
  "singapore": {
    circuitName: "Marina Bay Street Circuit",
    length: "4.940 km",
    turns: 19,
    laps: 62,
    raceDistance: "306.14 km",
    activeAeroZones: 4,
    drsZones: 4,
    lapRecord: "1:34.486",
  },
  // USA / Austin
  "united states": {
    circuitName: "Circuit of the Americas",
    length: "5.513 km",
    turns: 20,
    laps: 56,
    raceDistance: "308.41 km",
    activeAeroZones: 2,
    drsZones: 2,
    lapRecord: "1:36.169",
  },
  // Brazil
  "brazil": {
    circuitName: "Autódromo José Carlos Pace",
    length: "4.309 km",
    turns: 15,
    laps: 71,
    raceDistance: "305.88 km",
    activeAeroZones: 2,
    drsZones: 2,
    lapRecord: "1:10.540",
  },
  // Las Vegas
  "las vegas": {
    circuitName: "Las Vegas Strip Circuit",
    length: "6.201 km",
    turns: 17,
    laps: 50,
    raceDistance: "309.96 km",
    activeAeroZones: 2,
    drsZones: 2,
    lapRecord: "1:35.490",
  },
  // Qatar
  "qatar": {
    circuitName: "Lusail International Circuit",
    length: "5.419 km",
    turns: 16,
    laps: 57,
    raceDistance: "308.61 km",
    activeAeroZones: 1,
    drsZones: 1,
    lapRecord: "1:24.319",
  },
  // Abu Dhabi
  "abu dhabi": {
    circuitName: "Yas Marina Circuit",
    length: "5.281 km",
    turns: 16,
    laps: 58,
    raceDistance: "306.18 km",
    activeAeroZones: 2,
    drsZones: 2,
    lapRecord: "1:26.103",
  },
  // Portugal / Portimão
  "portugal": {
    circuitName: "Autódromo Internacional do Algarve",
    length: "4.653 km",
    turns: 15,
    laps: 66,
    raceDistance: "306.83 km",
    activeAeroZones: 2,
    drsZones: 2,
    lapRecord: "1:18.750",
    firstGrandPrix: 2020,
  },
  // Turkey / Istanbul Park
  "turkey": {
    circuitName: "Istanbul Park",
    length: "5.338 km",
    turns: 14,
    laps: 58,
    raceDistance: "309.40 km",
    activeAeroZones: 2,
    drsZones: 2,
    lapRecord: "1:24.770",
    firstGrandPrix: 2005,
  },
};

const SPEC_SPONSOR_PHRASES = [
  "qatar airways",
  "etihad airways",
  "gulf air",
  "singapore airlines",
  "crypto com",
  "msc cruises",
  "tag heuer",
  "louis vuitton",
  "aramco",
  "heineken",
  "lenovo",
  "pirelli",
  "rolex",
];

function normaliseSpecText(value?: string | null): string {
  const clean = (value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  if (!clean) return "";
  let padded = ` ${clean} `;
  for (const phrase of SPEC_SPONSOR_PHRASES) {
    padded = padded.split(` ${phrase} `).join(" ");
  }
  return padded.trim().replace(/\s+/g, " ") || clean;
}

function hasWord(field: string, token: string): boolean {
  return ` ${field} `.includes(` ${token} `);
}

const CIRCUIT_KEY_TO_SPEC_KEY: Record<number, string> = {
  10: "australia",
  49: "china",
  46: "japan",
  151: "miami",
  23: "canada",
  22: "monaco",
  15: "spain",
  19: "austria",
  2: "britain",
  7: "belgium",
  4: "hungary",
  55: "netherlands",
  39: "monza",
  144: "azerbaijan",
  63: "bahrain",
  61: "singapore",
  9: "united states",
  65: "mexico",
  14: "brazil",
  152: "las vegas",
  150: "qatar",
  70: "abu dhabi",
  149: "saudi",
  6: "imola",
  147: "portugal",
  59: "turkey",
};

/**
 * Resolves circuit specs by querying location, country, or event name.
 * Specific venue names/cities are checked BEFORE broad country keys so
 * multi-venue countries (Spain: Madrid vs Barcelona; US: Miami/Vegas/Austin;
 * Italy: Monza vs Imola) always resolve accurately.
 */
export function getCircuitSpec(query?: string | null): CircuitSpec {
  if (!query) {
    return {
      circuitName: "Grand Prix Circuit",
      length: "TBA",
      turns: 0,
      laps: 0,
      raceDistance: "TBA",
      activeAeroZones: 0,
      drsZones: 0,
    };
  }

  const normalized = normaliseSpecText(query);

  // 1. Specific city / circuit / multi-venue disambiguation first
  if (hasWord(normalized, "madrid") || hasWord(normalized, "madring") || hasWord(normalized, "ifema")) return CIRCUIT_SPECS["madrid"];
  if (hasWord(normalized, "barcelona") || hasWord(normalized, "catalunya") || hasWord(normalized, "montmelo")) return CIRCUIT_SPECS["spain"];
  if (hasWord(normalized, "miami")) return CIRCUIT_SPECS["miami"];
  if (hasWord(normalized, "las vegas") || hasWord(normalized, "vegas") || hasWord(normalized, "strip")) return CIRCUIT_SPECS["las vegas"];
  if (hasWord(normalized, "cota") || hasWord(normalized, "austin") || hasWord(normalized, "texas") || hasWord(normalized, "circuit of the americas")) return CIRCUIT_SPECS["united states"];
  if (hasWord(normalized, "imola") || hasWord(normalized, "emilia romagna") || hasWord(normalized, "enzo e dino ferrari")) return CIRCUIT_SPECS["imola"];
  if (hasWord(normalized, "monza") || hasWord(normalized, "italian grand prix")) return CIRCUIT_SPECS["monza"];
  if (hasWord(normalized, "portimao") || hasWord(normalized, "algarve") || hasWord(normalized, "portuguese") || hasWord(normalized, "portugal")) return CIRCUIT_SPECS["portugal"];
  if (hasWord(normalized, "istanbul") || hasWord(normalized, "turkish") || hasWord(normalized, "turkiye") || hasWord(normalized, "turkey")) return CIRCUIT_SPECS["turkey"];
  if (hasWord(normalized, "albert park") || hasWord(normalized, "melbourne") || hasWord(normalized, "australian")) return CIRCUIT_SPECS["australia"];
  if (hasWord(normalized, "shanghai") || hasWord(normalized, "chinese")) return CIRCUIT_SPECS["china"];
  if (hasWord(normalized, "suzuka") || hasWord(normalized, "japanese")) return CIRCUIT_SPECS["japan"];
  if (hasWord(normalized, "sakhir") || hasWord(normalized, "bahrain")) return CIRCUIT_SPECS["bahrain"];
  if (hasWord(normalized, "jeddah") || hasWord(normalized, "saudi")) return CIRCUIT_SPECS["saudi"];
  if (hasWord(normalized, "silverstone") || hasWord(normalized, "british") || hasWord(normalized, "great britain") || hasWord(normalized, "united kingdom") || hasWord(normalized, "uk")) return CIRCUIT_SPECS["britain"];
  if (hasWord(normalized, "hungaroring") || hasWord(normalized, "budapest") || hasWord(normalized, "hungarian")) return CIRCUIT_SPECS["hungary"];
  if (hasWord(normalized, "spa") || hasWord(normalized, "francorchamps") || hasWord(normalized, "belgian")) return CIRCUIT_SPECS["belgium"];
  if (hasWord(normalized, "zandvoort") || hasWord(normalized, "dutch")) return CIRCUIT_SPECS["netherlands"];
  if (hasWord(normalized, "baku") || hasWord(normalized, "azerbaijan")) return CIRCUIT_SPECS["azerbaijan"];
  if (hasWord(normalized, "marina bay") || hasWord(normalized, "singapore")) return CIRCUIT_SPECS["singapore"];
  if (hasWord(normalized, "hermanos") || hasWord(normalized, "mexico") || hasWord(normalized, "mexican")) return CIRCUIT_SPECS["mexico"];
  if (hasWord(normalized, "interlagos") || hasWord(normalized, "sao paulo") || hasWord(normalized, "jose carlos pace") || hasWord(normalized, "brazilian")) return CIRCUIT_SPECS["brazil"];
  if (hasWord(normalized, "lusail") || hasWord(normalized, "losail") || hasWord(normalized, "doha") || hasWord(normalized, "qatar")) return CIRCUIT_SPECS["qatar"];
  if (hasWord(normalized, "yas marina") || hasWord(normalized, "yas island") || hasWord(normalized, "abu dhabi") || hasWord(normalized, "uae") || hasWord(normalized, "united arab emirates")) return CIRCUIT_SPECS["abu dhabi"];
  if (hasWord(normalized, "spielberg") || hasWord(normalized, "red bull ring") || hasWord(normalized, "austrian") || hasWord(normalized, "styrian")) return CIRCUIT_SPECS["austria"];
  if (hasWord(normalized, "montreal") || hasWord(normalized, "gilles") || hasWord(normalized, "canadian")) return CIRCUIT_SPECS["canada"];
  if (hasWord(normalized, "monte carlo") || hasWord(normalized, "monaco")) return CIRCUIT_SPECS["monaco"];
  if (hasWord(normalized, "spanish grand prix")) return CIRCUIT_SPECS["madrid"];
  if (hasWord(normalized, "italy") || hasWord(normalized, "italian")) return CIRCUIT_SPECS["monza"];

  // 2. Direct CIRCUIT_SPECS key match (whole-word)
  for (const [key, spec] of Object.entries(CIRCUIT_SPECS)) {
    if (hasWord(normalized, key)) {
      return spec;
    }
  }

  const trimmedQuery = query.trim();
  return {
    circuitName:
      trimmedQuery && trimmedQuery.toLowerCase() !== "grand prix"
        ? trimmedQuery
        : "Grand Prix Circuit",
    length: "TBA",
    turns: 0,
    laps: 0,
    raceDistance: "TBA",
    activeAeroZones: 0,
    drsZones: 0,
  };
}

/**
 * Resolves circuit specs across location, name, country, and circuitKey in specificity order
 * so multi-venue countries (US, Italy, Spain) and shifted 2027 round numbers always match the specific circuit.
 */
export function resolveCircuitSpec(
  lookup?: {
    name?: string | null;
    location?: string | null;
    country?: string | null;
    circuitKey?: number | string | null;
    round?: number | string | null;
  } | null,
): CircuitSpec {
  for (const field of [lookup?.location, lookup?.name, lookup?.country]) {
    if (!field) continue;
    const spec = getCircuitSpec(field);
    if (spec.turns > 0) {
      return spec;
    }
  }
  if (lookup?.circuitKey !== undefined && lookup?.circuitKey !== null && lookup.circuitKey !== "") {
    const kNum = typeof lookup.circuitKey === "string" ? parseInt(lookup.circuitKey, 10) : lookup.circuitKey;
    const specKey = !Number.isNaN(kNum) ? CIRCUIT_KEY_TO_SPEC_KEY[kNum] : undefined;
    if (specKey && CIRCUIT_SPECS[specKey]) {
      return CIRCUIT_SPECS[specKey];
    }
  }
  return getCircuitSpec(lookup?.name || lookup?.location || lookup?.country);
}
