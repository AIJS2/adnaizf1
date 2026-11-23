import { useState, useEffect, useRef, useMemo, useContext } from 'react';
import { useNavigate } from 'react-router-dom';
import { QueryClientContext } from '@tanstack/react-query';
import {
  Search, X, User, Users, Flag, Trophy, Activity,
  LayoutDashboard, MapPin, CornerDownLeft, Calculator, Radio, Grid3X3, Zap, BookOpen, Factory, type LucideIcon
} from 'lucide-react';
import { teamLogos, getTeamColor, getDriverColor, getTeamLogoToneClass } from '../../data/teamData';
import { DriverPortrait, TeamCarImage } from './F1Media';
import { API_URL } from '../../config';
import { fetchAllRaces } from '../../services/api';
import { applyNavigationDirection, preloadRouteChunk } from '../../utils/routeTransitions';

const year = new Date().getFullYear();

// Static base items for instant zero-latency search
/** One searchable entry in the palette (a page, team, circuit, or driver). */
interface SearchItem {
  id: string;
  type: string;
  title: string;
  subtitle?: string;
  link?: string;
  icon?: LucideIcon;
  keywords?: string[];
  team?: string;
  code?: string;
  number?: string | number;
  round?: number | string;
}

interface CommandPaletteProps {
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
}

const defaultSearchItems: SearchItem[] = [
  // Pages & Tools
  {
    id: 'page-dashboard',
    type: 'Pages',
    title: 'Live Dashboard',
    subtitle: 'Upcoming Grand Prix countdown, weather & recent podiums',
    link: '/dashboard',
    icon: LayoutDashboard,
    keywords: ['home', 'race', 'live', 'countdown', 'weather', 'beranda', 'jadwal']
  },
  {
    id: 'page-races',
    type: 'Pages',
    title: 'Race Calendar & Circuits',
    subtitle: 'All season Grand Prix events, track maps & session details',
    link: '/races',
    icon: Flag,
    keywords: ['calendar', 'schedule', 'circuit', 'tracks', 'jadwal', 'balapan']
  },
  {
    id: 'page-stats',
    type: 'Pages',
    title: 'Championship Standings',
    subtitle: 'Official Driver & Constructor Championship leaderboard',
    link: '/stats',
    icon: Trophy,
    keywords: ['standings', 'leaderboard', 'points', 'klasemen', 'poin', 'rank']
  },
  {
    id: 'page-drivers',
    type: 'Pages',
    title: 'F1 Drivers Grid',
    subtitle: 'Official 2026 driver portraits, race numbers & career bios',
    link: '/drivers',
    icon: User,
    keywords: ['drivers', 'roster', 'grid', 'portraits', 'pembalap', 'foto']
  },
  {
    id: 'page-teams',
    type: 'Pages',
    title: 'F1 Teams & Cars',
    subtitle: '2026 constructor liveries, F1 car renders & driver lineups',
    link: '/teams',
    icon: Factory,
    keywords: ['teams', 'constructors', 'konstruktor', 'cars', 'liveries', 'tim', 'mobil']
  },
  {
    id: 'page-compare',
    type: 'Pages',
    title: 'Driver H2H Compare',
    subtitle: 'Universal head-to-head battle comparator & progression charts',
    link: '/compare',
    icon: Users,
    keywords: ['compare', 'h2h', 'versus', 'head to head', 'duel', 'bandingkan']
  },
  {
    id: 'page-telemetry',
    type: 'Pages',
    title: 'Race Telemetry',
    subtitle: 'Pick a race weekend, then inspect speed, throttle & delta traces',
    link: '/races',
    icon: Activity,
    keywords: ['telemetry', 'data', 'speed', 'delta', 'throttle', 'brake', 'gear', 'grafik']
  },
  {
    id: 'page-live',
    type: 'Pages',
    title: 'Live Timing Tower',
    subtitle: 'Real-time car positions, gaps, intervals, sectors & race control',
    link: '/live',
    icon: Radio,
    keywords: ['live', 'timing', 'signalr', 'tower', 'gaps', 'sectors', 'radio']
  },
  {
    id: 'page-simulator',
    type: 'Pages',
    title: 'Championship Simulator',
    subtitle: 'Model podium outcomes across remaining rounds and sprints',
    link: '/simulator',
    icon: Calculator,
    keywords: ['simulator', 'what if', 'math', 'clinch', 'title', 'calculator']
  },
  {
    id: 'page-ghost',
    type: 'Pages',
    title: 'Ghost Race Duel',
    subtitle: 'Replay two cars head-to-head around the circuit lap trace',
    link: '/ghost',
    icon: Zap,
    keywords: ['ghost', 'replay', 'duel', 'lap', 'animation']
  },
  {
    id: 'page-bingo',
    type: 'Pages',
    title: 'Race Weekend Bingo',
    subtitle: 'Interactive 5x5 race-day bingo card with custom seed sharing',
    link: '/bingo',
    icon: Grid3X3,
    keywords: ['bingo', 'game', 'card', 'watchalong']
  },
  {
    id: 'page-guide',
    type: 'Pages',
    title: 'Field Guide',
    subtitle: 'How to read lap progression, telemetry traces & tyre strategy',
    link: '/guide',
    icon: BookOpen,
    keywords: ['guide', 'docs', 'help', 'how to', 'panduan']
  },

  // Teams
  {
    id: 'team-red_bull_racing',
    type: 'Teams',
    title: 'Red Bull Racing',
    subtitle: 'Formula One Team · Milton Keynes, UK',
    team: 'Red Bull Racing',
    link: '/team/red_bull_racing',
    icon: Users,
    keywords: ['red bull', 'rbr', 'verstappen', 'hadjar', 'honda']
  },
  {
    id: 'team-ferrari',
    type: 'Teams',
    title: 'Scuderia Ferrari',
    subtitle: 'Formula One Team · Maranello, Italy',
    team: 'Ferrari',
    link: '/team/ferrari',
    icon: Users,
    keywords: ['ferrari', 'scuderia', 'leclerc', 'hamilton']
  },
  {
    id: 'team-mclaren',
    type: 'Teams',
    title: 'McLaren F1 Team',
    subtitle: 'Formula One Team · Woking, UK',
    team: 'McLaren',
    link: '/team/mclaren',
    icon: Users,
    keywords: ['mclaren', 'norris', 'piastri', 'papaya']
  },
  {
    id: 'team-mercedes',
    type: 'Teams',
    title: 'Mercedes-AMG PETRONAS',
    subtitle: 'Formula One Team · Brackley, UK',
    team: 'Mercedes',
    link: '/team/mercedes',
    icon: Users,
    keywords: ['mercedes', 'russell', 'antonelli', 'silver arrows']
  },
  {
    id: 'team-aston_martin',
    type: 'Teams',
    title: 'Aston Martin Aramco',
    subtitle: 'Formula One Team · Silverstone, UK',
    team: 'Aston Martin',
    link: '/team/aston_martin',
    icon: Users,
    keywords: ['aston martin', 'alonso', 'stroll']
  },
  {
    id: 'team-alpine',
    type: 'Teams',
    title: 'Alpine F1 Team',
    subtitle: 'Formula One Team · Enstone, UK',
    team: 'Alpine',
    link: '/team/alpine',
    icon: Users,
    keywords: ['alpine', 'gasly', 'colapinto', 'renault']
  },
  {
    id: 'team-williams',
    type: 'Teams',
    title: 'Williams Racing',
    subtitle: 'Formula One Team · Grove, UK',
    team: 'Williams',
    link: '/team/williams',
    icon: Users,
    keywords: ['williams', 'albon', 'sainz']
  },
  {
    id: 'team-rb',
    type: 'Teams',
    title: 'Visa Cash App RB (Racing Bulls)',
    subtitle: 'Formula One Team · Faenza, Italy',
    team: 'RB',
    link: '/team/rb',
    icon: Users,
    keywords: ['rb', 'racing bulls', 'alpha tauri', 'tsunoda', 'lawson']
  },
  {
    id: 'team-sauber',
    type: 'Teams',
    title: 'Audi F1 Team',
    subtitle: 'Formula One Team · Hinwil, Switzerland',
    team: 'Audi',
    link: '/team/audi',
    icon: Users,
    keywords: ['audi', 'sauber', 'kick sauber', 'stake', 'hulkenberg', 'bortoleto']
  },
  {
    id: 'team-haas_f1_team',
    type: 'Teams',
    title: 'Haas F1 Team',
    subtitle: 'Formula One Team · Kannapolis, USA',
    team: 'Haas F1 Team',
    link: '/team/haas_f1_team',
    icon: Users,
    keywords: ['haas', 'bearman', 'ocon']
  },
  {
    id: 'team-cadillac_f1_team',
    type: 'Teams',
    title: 'Cadillac F1 Team',
    subtitle: 'Formula One Team · Fishers, USA & Silverstone, UK',
    team: 'Cadillac F1 Team',
    link: '/team/cadillac_f1_team',
    icon: Users,
    keywords: ['cadillac', 'perez', 'checo', 'bottas', 'gm', 'general motors']
  },
  {
    id: 'driver-max_verstappen',
    type: 'Drivers',
    title: 'Max Verstappen',
    code: 'VER',
    number: 3,
    team: 'Red Bull Racing',
    subtitle: '#3 · Red Bull Racing',
    link: '/driver/max_verstappen',
    icon: User,
    keywords: ['max', 'verstappen', 'ver', 'red bull', '3']
  },
  {
    id: 'driver-isack_hadjar',
    type: 'Drivers',
    title: 'Isack Hadjar',
    code: 'HAD',
    number: 6,
    team: 'Red Bull Racing',
    subtitle: '#6 · Red Bull Racing',
    link: '/driver/isack_hadjar',
    icon: User,
    keywords: ['isack', 'hadjar', 'had', 'red bull', '6']
  },
  {
    id: 'driver-lando_norris',
    type: 'Drivers',
    title: 'Lando Norris',
    code: 'NOR',
    number: 1,
    team: 'McLaren',
    subtitle: '#1 · McLaren',
    link: '/driver/lando_norris',
    icon: User,
    keywords: ['lando', 'norris', 'nor', 'mclaren', 'champion', '1']
  },
  {
    id: 'driver-oscar_piastri',
    type: 'Drivers',
    title: 'Oscar Piastri',
    code: 'PIA',
    number: 81,
    team: 'McLaren',
    subtitle: '#81 · McLaren',
    link: '/driver/oscar_piastri',
    icon: User,
    keywords: ['oscar', 'piastri', 'pia', 'mclaren', '81']
  },
  {
    id: 'driver-charles_leclerc',
    type: 'Drivers',
    title: 'Charles Leclerc',
    code: 'LEC',
    number: 16,
    team: 'Ferrari',
    subtitle: '#16 · Ferrari',
    link: '/driver/charles_leclerc',
    icon: User,
    keywords: ['charles', 'leclerc', 'lec', 'ferrari', '16']
  },
  {
    id: 'driver-lewis_hamilton',
    type: 'Drivers',
    title: 'Lewis Hamilton',
    code: 'HAM',
    number: 44,
    team: 'Ferrari',
    subtitle: '#44 · Ferrari',
    link: '/driver/lewis_hamilton',
    icon: User,
    keywords: ['lewis', 'hamilton', 'ham', 'ferrari', '7x champion', '44']
  },
  {
    id: 'driver-george_russell',
    type: 'Drivers',
    title: 'George Russell',
    code: 'RUS',
    number: 63,
    team: 'Mercedes',
    subtitle: '#63 · Mercedes',
    link: '/driver/george_russell',
    icon: User,
    keywords: ['george', 'russell', 'rus', 'mercedes', '63']
  },
  {
    id: 'driver-andrea_kimi_antonelli',
    type: 'Drivers',
    title: 'Kimi Antonelli',
    code: 'ANT',
    number: 12,
    team: 'Mercedes',
    subtitle: '#12 · Mercedes',
    link: '/driver/andrea_kimi_antonelli',
    icon: User,
    keywords: ['kimi', 'antonelli', 'andrea', 'ant', 'mercedes', '12']
  },
  {
    id: 'driver-fernando_alonso',
    type: 'Drivers',
    title: 'Fernando Alonso',
    code: 'ALO',
    number: 14,
    team: 'Aston Martin',
    subtitle: '#14 · Aston Martin',
    link: '/driver/fernando_alonso',
    icon: User,
    keywords: ['fernando', 'alonso', 'alo', 'aston martin', 'el nano', '14']
  },
  {
    id: 'driver-lance_stroll',
    type: 'Drivers',
    title: 'Lance Stroll',
    code: 'STR',
    number: 18,
    team: 'Aston Martin',
    subtitle: '#18 · Aston Martin',
    link: '/driver/lance_stroll',
    icon: User,
    keywords: ['lance', 'stroll', 'str', 'aston martin', '18']
  },
  {
    id: 'driver-pierre_gasly',
    type: 'Drivers',
    title: 'Pierre Gasly',
    code: 'GAS',
    number: 10,
    team: 'Alpine',
    subtitle: '#10 · Alpine',
    link: '/driver/pierre_gasly',
    icon: User,
    keywords: ['pierre', 'gasly', 'gas', 'alpine', '10']
  },
  {
    id: 'driver-franco_colapinto',
    type: 'Drivers',
    title: 'Franco Colapinto',
    code: 'COL',
    number: 43,
    team: 'Alpine',
    subtitle: '#43 · Alpine',
    link: '/driver/franco_colapinto',
    icon: User,
    keywords: ['franco', 'colapinto', 'col', 'alpine', 'argentina', '43']
  },
  {
    id: 'driver-alexander_albon',
    type: 'Drivers',
    title: 'Alexander Albon',
    code: 'ALB',
    number: 23,
    team: 'Williams',
    subtitle: '#23 · Williams',
    link: '/driver/alexander_albon',
    icon: User,
    keywords: ['alexander', 'albon', 'alb', 'williams', '23']
  },
  {
    id: 'driver-carlos_sainz',
    type: 'Drivers',
    title: 'Carlos Sainz',
    code: 'SAI',
    number: 55,
    team: 'Williams',
    subtitle: '#55 · Williams',
    link: '/driver/carlos_sainz',
    icon: User,
    keywords: ['carlos', 'sainz', 'sai', 'williams', 'smooth operator', '55']
  },
  {
    id: 'driver-nico_hulkenberg',
    type: 'Drivers',
    title: 'Nico Hulkenberg',
    code: 'HUL',
    number: 27,
    team: 'Audi',
    subtitle: '#27 · Audi',
    link: '/driver/nico_hulkenberg',
    icon: User,
    keywords: ['nico', 'hulkenberg', 'hul', 'audi', 'sauber', 'hulk', '27']
  },
  {
    id: 'driver-gabriel_bortoleto',
    type: 'Drivers',
    title: 'Gabriel Bortoleto',
    code: 'BOR',
    number: 5,
    team: 'Audi',
    subtitle: '#5 · Audi',
    link: '/driver/gabriel_bortoleto',
    icon: User,
    keywords: ['gabriel', 'bortoleto', 'bor', 'audi', 'sauber', 'brazil', '5']
  },
  {
    id: 'driver-yuki_tsunoda',
    type: 'Drivers',
    title: 'Yuki Tsunoda',
    code: 'TSU',
    number: 22,
    team: 'Racing Bulls',
    subtitle: '#22 · Racing Bulls',
    link: '/driver/yuki_tsunoda',
    icon: User,
    keywords: ['yuki', 'tsunoda', 'tsu', 'rb', 'racing bulls', 'japan', '22']
  },
  {
    id: 'driver-liam_lawson',
    type: 'Drivers',
    title: 'Liam Lawson',
    code: 'LAW',
    number: 30,
    team: 'Racing Bulls',
    subtitle: '#30 · Racing Bulls',
    link: '/driver/liam_lawson',
    icon: User,
    keywords: ['liam', 'lawson', 'law', 'rb', 'racing bulls', 'red bull', '30']
  },
  {
    id: 'driver-oliver_bearman',
    type: 'Drivers',
    title: 'Oliver Bearman',
    code: 'BEA',
    number: 87,
    team: 'Haas F1 Team',
    subtitle: '#87 · Haas F1 Team',
    link: '/driver/oliver_bearman',
    icon: User,
    keywords: ['oliver', 'bearman', 'bea', 'haas', '87']
  },
  {
    id: 'driver-esteban_ocon',
    type: 'Drivers',
    title: 'Esteban Ocon',
    code: 'OCO',
    number: 31,
    team: 'Haas F1 Team',
    subtitle: '#31 · Haas F1 Team',
    link: '/driver/esteban_ocon',
    icon: User,
    keywords: ['esteban', 'ocon', 'oco', 'haas', '31']
  },
  {
    id: 'driver-sergio_perez',
    type: 'Drivers',
    title: 'Sergio Pérez',
    code: 'PER',
    number: 11,
    team: 'Cadillac F1 Team',
    subtitle: '#11 · Cadillac F1 Team',
    link: '/driver/sergio_perez',
    icon: User,
    keywords: ['sergio', 'perez', 'pérez', 'checo', 'per', 'cadillac', 'mexico', '11']
  },
  {
    id: 'driver-valtteri_bottas',
    type: 'Drivers',
    title: 'Valtteri Bottas',
    code: 'BOT',
    number: 77,
    team: 'Cadillac F1 Team',
    subtitle: '#77 · Cadillac F1 Team',
    link: '/driver/valtteri_bottas',
    icon: User,
    keywords: ['valtteri', 'bottas', 'bot', 'cadillac', 'finland', '77']
  },
  {
    id: 'driver-arvid_lindblad',
    type: 'Drivers',
    title: 'Arvid Lindblad',
    code: 'LIN',
    number: 41,
    team: 'RB',
    subtitle: '#41 · Racing Bulls',
    link: '/driver/arvid_lindblad',
    icon: User,
    keywords: ['arvid', 'lindblad', 'lin', 'rb', 'racing bulls', '41']
  },
  {
    id: 'driver-rafael_camara',
    type: 'Drivers',
    title: 'Rafael Camara',
    code: 'CAM',
    number: 51,
    team: 'Haas F1 Team',
    subtitle: '#51 · Haas F1 Team',
    link: '/driver/rafael_camara',
    icon: User,
    keywords: ['rafael', 'camara', 'câmara', 'cam', 'haas', '51']
  },

  // Grand Prix Circuits & Races
  {
    id: 'race-bahrain',
    type: 'Circuits',
    title: 'Bahrain Grand Prix',
    subtitle: 'Bahrain International Circuit · Round 1',
    round: 1,
    link: `/race/${year}/1`,
    icon: MapPin,
    keywords: ['bahrain', 'sakhir', 'round 1', 'desert']
  },
  {
    id: 'race-saudi',
    type: 'Circuits',
    title: 'Saudi Arabian Grand Prix',
    subtitle: 'Jeddah Corniche Circuit · Round 2',
    round: 2,
    link: `/race/${year}/2`,
    icon: MapPin,
    keywords: ['saudi arabia', 'jeddah', 'round 2', 'corniche']
  },
  {
    id: 'race-australia',
    type: 'Circuits',
    title: 'Australian Grand Prix',
    subtitle: 'Albert Park Circuit, Melbourne · Round 3',
    round: 3,
    link: `/race/${year}/3`,
    icon: MapPin,
    keywords: ['australia', 'melbourne', 'albert park', 'round 3']
  },
  {
    id: 'race-japan',
    type: 'Circuits',
    title: 'Japanese Grand Prix',
    subtitle: 'Suzuka International Racing Course · Round 4',
    round: 4,
    link: `/race/${year}/4`,
    icon: MapPin,
    keywords: ['japan', 'suzuka', 'round 4', 'figure 8']
  },
  {
    id: 'race-china',
    type: 'Circuits',
    title: 'Chinese Grand Prix',
    subtitle: 'Shanghai International Circuit · Round 5',
    round: 5,
    link: `/race/${year}/5`,
    icon: MapPin,
    keywords: ['china', 'shanghai', 'round 5']
  },
  {
    id: 'race-miami',
    type: 'Circuits',
    title: 'Miami Grand Prix',
    subtitle: 'Miami International Autodrome · Round 6',
    round: 6,
    link: `/race/${year}/6`,
    icon: MapPin,
    keywords: ['miami', 'florida', 'usa', 'round 6', 'hard rock stadium']
  },
  {
    id: 'race-monaco',
    type: 'Circuits',
    title: 'Monaco Grand Prix',
    subtitle: 'Circuit de Monaco, Monte Carlo · Round 8',
    round: 8,
    link: `/race/${year}/8`,
    icon: MapPin,
    keywords: ['monaco', 'monte carlo', 'round 8', 'street circuit', 'principality']
  },
  {
    id: 'race-silverstone',
    type: 'Circuits',
    title: 'British Grand Prix',
    subtitle: 'Silverstone Circuit · Round 12',
    round: 12,
    link: `/race/${year}/12`,
    icon: MapPin,
    keywords: ['britain', 'silverstone', 'england', 'uk', 'round 12', 'copse', 'maggotts']
  },
  {
    id: 'race-spa',
    type: 'Circuits',
    title: 'Belgian Grand Prix',
    subtitle: 'Circuit de Spa-Francorchamps · Round 14',
    round: 14,
    link: `/race/${year}/14`,
    icon: MapPin,
    keywords: ['belgium', 'spa', 'francorchamps', 'eau rouge', 'raidillon', 'round 14']
  },
  {
    id: 'race-monza',
    type: 'Circuits',
    title: 'Italian Grand Prix',
    subtitle: 'Autodromo Nazionale Monza · Round 16',
    round: 16,
    link: `/race/${year}/16`,
    icon: MapPin,
    keywords: ['italy', 'monza', 'temple of speed', 'round 16', 'tifosi']
  },
  {
    id: 'race-singapore',
    type: 'Circuits',
    title: 'Singapore Grand Prix',
    subtitle: 'Marina Bay Street Circuit · Round 18',
    round: 18,
    link: `/race/${year}/18`,
    icon: MapPin,
    keywords: ['singapore', 'marina bay', 'night race', 'round 18']
  },
  {
    id: 'race-brazil',
    type: 'Circuits',
    title: 'Sao Paulo Grand Prix',
    subtitle: 'Autodromo Jose Carlos Pace, Interlagos · Round 21',
    round: 21,
    link: `/race/${year}/21`,
    icon: MapPin,
    keywords: ['brazil', 'interlagos', 'sao paulo', 'senna', 'round 21']
  },
  {
    id: 'race-las-vegas',
    type: 'Circuits',
    title: 'Las Vegas Grand Prix',
    subtitle: 'Las Vegas Strip Circuit · Round 22',
    round: 22,
    link: `/race/${year}/22`,
    icon: MapPin,
    keywords: ['las vegas', 'vegas', 'strip', 'nevada', 'round 22']
  },
  {
    id: 'race-abu-dhabi',
    type: 'Circuits',
    title: 'Abu Dhabi Grand Prix',
    subtitle: 'Yas Marina Circuit · Round 24',
    round: 24,
    link: `/race/${year}/24`,
    icon: MapPin,
    keywords: ['abu dhabi', 'yas marina', 'season finale', 'round 24']
  }
];

const CATEGORIES = ['All', 'Drivers', 'Teams', 'Circuits', 'Pages'];

export default function CommandPalette({ isOpen, setIsOpen }: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [items, setItems] = useState<SearchItem[]>(defaultSearchItems);

  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (!isOpen) return;
    const prevActive = document.activeElement as HTMLElement | null;
    setQuery('');
    setSelectedIndex(0);
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 30);
    return () => {
      window.clearTimeout(timer);
      prevActive?.focus?.();
    };
  }, [isOpen]);

  const queryClient = useContext(QueryClientContext);
  const hasLoadedDynamicRef = useRef(false);

  useEffect(() => {
    if (!isOpen || hasLoadedDynamicRef.current) return;
    const controller = new AbortController();
    const fetchDynamicItems = async () => {
      try {
        const currentYr = new Date().getFullYear();
        let racesRaw: unknown;
        if (queryClient) {
          racesRaw = await queryClient.fetchQuery({
            queryKey: ['races', currentYr],
            queryFn: ({ signal }) => fetchAllRaces(currentYr, signal),
            staleTime: 5 * 60 * 1000,
          });
        } else {
          const res = await fetch(`${API_URL}/api/races/${currentYr}`, { signal: controller.signal });
          if (!res.ok) return;
          racesRaw = await res.json();
        }
        const racesData = Array.isArray(racesRaw)
          ? racesRaw
          : Array.isArray((racesRaw as { races?: unknown[] } | null)?.races)
            ? (racesRaw as { races: Record<string, unknown>[] }).races
            : [];
        if (racesData.length > 0) {
          hasLoadedDynamicRef.current = true;
          const dynamicRaces = racesData.map((r: Record<string, unknown>) => {
            const round = (r.round ?? r.round_number) as number | string | undefined;
            const name = (r.name ?? r.event_name) as string | undefined;
            const loc = typeof r.location === 'string' ? r.location : undefined;
            return {
              id: `race-${round}`,
              type: 'Circuits',
              title: name || `Round ${round}`,
              subtitle: `${loc || 'F1 Circuit'} · Round ${round}`,
              round,
              link: `/race/${currentYr}/${round}`,
              icon: MapPin,
              keywords: [name, loc, `round ${round}`].filter((v): v is string => Boolean(v)),
            };
          });

          setItems((prev) => {
            const staticNonRaces = prev.filter((i) => i.type !== 'Circuits');
            return [...staticNonRaces, ...dynamicRaces];
          });
        }
      } catch {
        // Ignore abort or offline errors; static fallback entries remain active
      }
    };
    void fetchDynamicItems();
    return () => controller.abort();
  }, [isOpen, queryClient]);

  // Filtered results
  const filteredItems = useMemo(() => {
    const cleanQuery = query.trim().toLowerCase();

    return items.filter(item => {
      // Category filter
      if (selectedCategory !== 'All' && item.type !== selectedCategory) {
        return false;
      }

      if (!cleanQuery) return true;

      const titleMatch = item.title?.toLowerCase().includes(cleanQuery);
      const subtitleMatch = item.subtitle?.toLowerCase().includes(cleanQuery);
      const codeMatch = item.code?.toLowerCase().includes(cleanQuery);
      const teamMatch = item.team?.toLowerCase().includes(cleanQuery);
      const keywordsMatch = item.keywords?.some(k => k.toLowerCase().includes(cleanQuery));

      return titleMatch || subtitleMatch || codeMatch || teamMatch || keywordsMatch;
    });
  }, [query, selectedCategory, items]);

  // Reset selected index when filtered list changes
  useEffect(() => {
    setSelectedIndex(0);
  }, [query, selectedCategory]);

  // Scroll active item into view
  useEffect(() => {
    if (listRef.current) {
      const activeEl = listRef.current.querySelector(`[data-index="${selectedIndex}"]`);
      if (activeEl) {
        activeEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }
  }, [selectedIndex]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Tab' && dialogRef.current) {
      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'input:not(:disabled), button:not(:disabled), [tabindex]:not([tabindex="-1"])'
        )
      );
      if (focusable.length > 0) {
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
          return;
        }
        if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
          return;
        }
      }
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex(prev => (prev < filteredItems.length - 1 ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex(prev => (prev > 0 ? prev - 1 : Math.max(0, filteredItems.length - 1)));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filteredItems[selectedIndex]) {
        handleSelect(filteredItems[selectedIndex]);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setIsOpen(false);
    }
  };

  const handleSelect = (item: SearchItem) => {
    setIsOpen(false);
    if (item.link) {
      if (typeof window !== 'undefined') {
        applyNavigationDirection(window.location.pathname, item.link);
      }
      navigate(item.link, { viewTransition: true });
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-16 md:pt-24 px-4 bg-tarmac/80 backdrop-blur-md animate-route-in overscroll-contain"
      onClick={() => setIsOpen(false)}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Search"
        className="w-full max-w-2xl bg-neutral-950 border border-neutral-800 rounded-lg shadow-2xl shadow-black/60 overflow-hidden flex flex-col max-h-[80vh] overscroll-contain animate-slide-in-bottom"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        {/* Search Input Bar: the red underline is the focus indicator. */}
        <div className="relative flex items-center px-4 py-3.5 border-b border-neutral-800 focus-within:border-red-600 transition-colors duration-150">
          <Search className="text-red-500 mr-3 shrink-0" size={20} aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            name="command-search"
            role="combobox"
            aria-expanded={isOpen}
            aria-controls="command-palette-results"
            aria-autocomplete="list"
            aria-activedescendant={
              filteredItems[selectedIndex] ? `command-palette-item-${filteredItems[selectedIndex].id}` : undefined
            }
            aria-label="Search drivers, teams, circuits or tools"
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Verstappen, Ferrari, Monaco, Compare…"
            className="w-full bg-transparent text-chalk text-base placeholder-neutral-500 focus:outline-hidden [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="h-9 w-9 inline-flex items-center justify-center text-neutral-300 hover:text-white rounded-md transition-colors mr-2 shrink-0"
            >
              <X size={16} aria-hidden="true" />
            </button>
          )}
          <span className="hidden sm:inline-block px-2 py-0.5 text-[11px] font-mono font-bold bg-neutral-800 text-neutral-400 rounded-sm border border-neutral-700">
            ESC
          </span>
        </div>

        {/* Filter Category Pills */}
        <div className="flex items-center gap-1.5 px-4 py-2 border-b border-neutral-800/80 bg-neutral-900/50 overflow-x-auto text-xs scrollbar-none">
          {CATEGORIES.map(cat => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              aria-pressed={selectedCategory === cat}
              className={`px-3 py-1 rounded-full font-medium transition-ui duration-150 shrink-0 ${selectedCategory === cat
                ? 'bg-red-600 text-white shadow-xs shadow-red-600/30 font-semibold'
                : 'bg-neutral-800/70 text-neutral-400 hover:text-white hover:bg-neutral-700/60'
                }`}
            >
              {cat}
            </button>
          ))}
          <span className="ml-auto text-[11px] text-neutral-500 hidden sm:inline shrink-0 font-mono">
            {filteredItems.length} result{filteredItems.length === 1 ? '' : 's'}
          </span>
        </div>

        {/* Results List */}
        <div
          ref={listRef}
          id="command-palette-results"
          role="listbox"
          aria-label="Search suggestions"
          className="flex-1 overflow-y-auto p-2 space-y-1 divide-y divide-neutral-800/20 max-h-[50vh] scrollbar-thin scrollbar-thumb-neutral-700"
        >
          {filteredItems.length === 0 ? (
            <div className="py-12 text-center text-neutral-500">
              <Search className="mx-auto mb-2 opacity-30 text-red-500" size={36} />
              <p className="text-sm font-medium text-neutral-400">No results found for "{query}"</p>
              <p className="text-xs text-neutral-600 mt-1">Try searching for driver names (Leclerc), teams (McLaren), or tools (Telemetry).</p>
            </div>
          ) : (
            filteredItems.map((item, idx) => {
              const isSelected = idx === selectedIndex;
              const Icon = item.icon || Flag;
              const accentColor = item.team
                ? ((item.type === 'Drivers' || item.type === 'driver') ? getDriverColor(item.title, item.team) : getTeamColor(item.team))
                : '#EF4444';

              return (
                <div
                  key={item.id}
                  id={`command-palette-item-${item.id}`}
                  role="option"
                  aria-selected={isSelected}
                  data-index={idx}
                  onClick={() => handleSelect(item)}
                  onMouseEnter={() => {
                    setSelectedIndex(idx);
                    if (item.link) preloadRouteChunk(item.link);
                  }}
                  className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl cursor-pointer transition-ui duration-150 group ${isSelected
                    ? 'bg-neutral-800/90 text-white shadow-md border border-neutral-700/70'
                    : 'hover:bg-neutral-800/50 text-neutral-300 border border-transparent'
                    }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {/* Item Avatar / Icon with team accent */}
                    <div
                      className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border relative overflow-hidden"
                      style={{
                        borderColor: item.team ? `${accentColor}55` : '#374151',
                        backgroundColor: isSelected ? '#18181b' : '#111827'
                      }}
                    >
                      {(item.type === 'Drivers' || item.type === 'driver') ? (
                        <DriverPortrait
                          codeOrName={item.code || item.title}
                          name={item.title}
                          teamColor={accentColor}
                          variant="avatar"
                          decorative
                          className="w-full h-full"
                        />
                      ) : item.team && teamLogos[item.team] ? (
                        <img
                          src={teamLogos[item.team]}
                          alt={item.team}
                          width={20}
                          height={20}
                          className={`w-5 h-5 object-contain ${getTeamLogoToneClass(item.team)}`}
                        />
                      ) : (
                        <Icon size={18} style={{ color: item.team ? accentColor : '#EF4444' }} />
                      )}
                      {item.team && (
                        <div
                          className="absolute bottom-0 left-0 right-0 h-0.5"
                          style={{ backgroundColor: accentColor }}
                        />
                      )}
                    </div>

                    {/* Title & Subtitle */}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm truncate text-white">
                          {item.title}
                        </span>
                        {item.code && (
                          <span className="px-1.5 py-0.2 text-[11px] font-mono font-bold bg-neutral-800 text-neutral-300 rounded-sm border border-neutral-700">
                            {item.code}
                          </span>
                        )}
                        {item.number !== undefined && (
                          <span
                            className="px-1.5 py-0.2 text-[11px] font-mono font-bold rounded-sm"
                            style={{
                              backgroundColor: `${accentColor}25`,
                              color: accentColor,
                              border: `1px solid ${accentColor}50`
                            }}
                          >
                            #{item.number}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-neutral-400 truncate">
                        {item.subtitle}
                      </p>
                    </div>
                  </div>

                  {/* Right side category badge / arrow */}
                  <div className="flex items-center gap-2.5 shrink-0 ml-3">
                    {item.type === 'Teams' && item.team && (
                      <TeamCarImage
                        teamName={item.team}
                        className="hidden sm:block w-16 shrink-0"
                        imgClassName="h-5 w-full object-contain opacity-90"
                      />
                    )}
                    <span className="px-2 py-0.5 text-[11px] font-medium rounded-full bg-neutral-800/90 text-neutral-400 border border-neutral-700/50">
                      {item.type}
                    </span>
                    <div className={`p-1 rounded-md transition-transform ${isSelected ? 'text-red-500 translate-x-0.5' : 'text-neutral-600'}`}>
                      <CornerDownLeft size={14} />
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer Shortcut Bar */}
        <div className="px-4 py-2.5 bg-neutral-950/80 border-t border-neutral-800 text-neutral-400 text-[11px] flex items-center justify-between">
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 bg-neutral-800 border border-neutral-700 rounded-sm text-neutral-300 font-mono text-[11px]">↑</kbd>
              <kbd className="px-1.5 py-0.5 bg-neutral-800 border border-neutral-700 rounded-sm text-neutral-300 font-mono text-[11px]">↓</kbd>
              <span>to navigate</span>
            </span>
            <span className="flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 bg-neutral-800 border border-neutral-700 rounded-sm text-neutral-300 font-mono text-[11px]">↵</kbd>
              <span>to select</span>
            </span>
            <span className="flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 bg-neutral-800 border border-neutral-700 rounded-sm text-neutral-300 font-mono text-[11px]">ESC</kbd>
              <span>to close</span>
            </span>
          </div>
          <span className="text-neutral-500 hidden md:inline">
            F1 Data Hub Quick Finder
          </span>
        </div>
      </div>
    </div>
  );
}
