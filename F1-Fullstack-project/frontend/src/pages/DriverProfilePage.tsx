import { useState, type ReactNode } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  teamLogos,
  getDriverColor,
  getTeamLogoToneClass,
  resolveTeamAssetKey,
} from '../data/teamData';
import {
  calculateAge,
  formatBirthDate,
  formatOrdinal,
  getDriverBio,
  splitDriverName,
} from '../data/driverBio';
import { DriverPortrait, TeamCarImage } from '../components/ui/F1Media';
import { CountryFlag } from '../components/ui/CountryFlag';
import { getCountryCode } from '../data/trackData';
import {
  Trophy,
  ArrowLeft,
  AlertTriangle,
  Users,
  TrendingUp,
  Flag,
  Zap,
  ArrowUpRight,
  Award,
  BarChart2,
  User,
  Download,
  GitCompareArrows,
} from 'lucide-react';
import {
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  AreaChart,
  Area,
} from 'recharts';
import { fetchChampionship, fetchDriverProfile } from '../services/api';
import {
  fetchChampionshipWithFallback,
  fetchDriverProfileWithFallback,
  type ChampionshipWithFallback,
  type DriverProfileWithFallback,
} from '../utils/seasonFallback';
import IncidentBreakdownModal from '../components/ui/IncidentBreakdownModal';
import { formatPoints, toNumber } from '../utils/data';
import { incidentBreakdownLabel, incidentTooltip } from '../utils/incidents';
import type { DriverProfile, DriverProgressionEntry } from '../types/f1';
import { applyNavigationDirection, preloadRouteChunk } from '../utils/routeTransitions';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

const INVALID_POSITION_THRESHOLD = 90;

const positionLabel = (position: number | string): string =>
  typeof position === 'number'
    ? position >= INVALID_POSITION_THRESHOLD
      ? '-'
      : `P${position}`
    : String(position);

interface HeroKpiCard {
  label: string;
  value: ReactNode;
  sub: string;
  icon: ReactNode;
  accent?: string;
}

const sprintBadgeLabel = (row: DriverProgressionEntry): string | null => {
  const status = row.sprint_status;
  const position = row.sprint_position;
  if (position == null && (status == null || status === '')) return null;
  if (position === 'DNF') return 'SPRINT DNF';
  if (position === 'DNS') return 'SPRINT DNS';
  const posNum = Number(position);
  if (Number.isFinite(posNum) && posNum > 0 && posNum < INVALID_POSITION_THRESHOLD) {
    const pts = Number(row.sprint_points) || 0;
    return `SPRINT P${posNum}${pts > 0 ? ` (+${pts})` : ''}`;
  }
  return 'SPRINT';
};

function renderFinishBadge(pos: number | string) {
  if (pos === 1 || pos === '1') {
    return (
      <span className="inline-flex items-center gap-1 font-mono font-black text-amber-300 tabular-nums">
        <Trophy size={13} className="text-amber-400 shrink-0" aria-hidden="true" />
        1
      </span>
    );
  }
  const str = String(pos).toUpperCase();
  if (str === 'DNF' || str === 'R') {
    return (
      <span className="inline-block px-2 py-0.5 rounded-xs text-xs font-mono font-black bg-red-500/15 text-red-400 border border-red-500/35">
        R
      </span>
    );
  }
  if (str === 'DNS') {
    return (
      <span className="inline-block px-2 py-0.5 rounded-xs text-xs font-mono font-black bg-orange-500/15 text-orange-400 border border-orange-500/35">
        DNS
      </span>
    );
  }
  const num = Number(pos);
  if (Number.isFinite(num) && num > 0 && num < INVALID_POSITION_THRESHOLD) {
    return (
      <span
        className={`font-mono font-bold tabular-nums ${
          num <= 3 ? 'text-chalk font-black' : num <= 10 ? 'text-emerald-300' : 'text-neutral-300'
        }`}
      >
        {num}
      </span>
    );
  }
  return <span className="font-mono text-neutral-500">-</span>;
}

const DriverProfilePage = () => {
  const { id } = useParams();
  const currentYear = new Date().getFullYear();

  const { data: profile, isLoading: loading, error } = useQuery<DriverProfileWithFallback | null>({
    queryKey: ['driverProfile', currentYear, id],
    queryFn: ({ signal }) =>
      fetchDriverProfileWithFallback(currentYear, id as string, signal, fetchDriverProfile),
    enabled: !!id,
  });

  const { data: championship } = useQuery<ChampionshipWithFallback | null>({
    queryKey: ['championship', currentYear],
    queryFn: async ({ signal }) => {
      try {
        return await fetchChampionshipWithFallback(currentYear, signal, fetchChampionship);
      } catch {
        return null;
      }
    },
    staleTime: 5 * 60 * 1000,
  });

  const activeYear = profile?.year ?? championship?.year ?? currentYear;
  const isFallbackSeason = Boolean(profile?.isFallbackSeason || championship?.isFallbackSeason);

  const [incidentModal, setIncidentModal] = useState<'dnf' | 'dns' | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  useDocumentTitle(profile?.name ? `${profile.name} · Driver Profile` : 'Driver Profile');

  const codeOrName = profile ? profile.abbreviation || profile.name : '';
  const teamColor = profile ? getDriverColor(codeOrName, profile.team) : '#e10600';
  const teamLogo = profile ? teamLogos[profile.team] : null;
  const bio = profile ? getDriverBio(codeOrName) ?? getDriverBio(profile.name) : null;

  if (loading) {
    return (
      <div className="bg-tarmac min-h-screen text-chalk font-sans">
        <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 xl:px-10 py-6 md:py-8 xl:py-10">
          <div className="motion-safe:animate-pulse space-y-6 w-full" role="status" aria-label="Loading driver profile">
            <span className="sr-only">Loading driver profile...</span>
            <div className="h-80 pit-panel rounded-xs w-full" />
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              <div className="xl:col-span-8 h-96 pit-panel rounded-xs" />
              <div className="xl:col-span-4 h-96 pit-panel rounded-xs" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="bg-tarmac min-h-screen text-chalk font-sans">
        <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 xl:px-10 py-10">
          <div className="pit-panel rounded-xs border-l-2 border-l-red-600 p-8 max-w-lg mx-auto text-center">
            <AlertTriangle className="text-red-500 mx-auto mb-4" size={40} aria-hidden="true" />
            <h1 className="text-2xl sm:text-3xl font-black uppercase italic mb-2">Driver Not Found</h1>
            <p className="text-neutral-400 text-sm mb-6">{error?.message || 'Could not load data for this driver.'}</p>
            <Link
              to="/drivers"
              className="inline-flex min-h-11 sm:min-h-0 sm:h-9 items-center gap-2 px-5 bg-red-600 hover:bg-red-500 text-white rounded-xs font-mono font-black text-xs uppercase tracking-wider transition-colors"
            >
              <ArrowLeft size={14} aria-hidden="true" /> Back to Drivers
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const tm = profile.teammate;
  const totalRacesH2H = tm?.race_h2h ? tm.race_h2h.driver_ahead + tm.race_h2h.teammate_ahead : 0;
  const raceH2HPct = totalRacesH2H > 0 && tm?.race_h2h ? (tm.race_h2h.driver_ahead / totalRacesH2H) * 100 : 50;
  const totalQualiH2H = tm?.quali_h2h ? tm.quali_h2h.driver_ahead + tm.quali_h2h.teammate_ahead : 0;
  const qualiH2HPct = totalQualiH2H > 0 && tm?.quali_h2h ? (tm.quali_h2h.driver_ahead / totalQualiH2H) * 100 : 50;

  const progression: DriverProgressionEntry[] = profile.progression ?? [];
  const { firstName, lastName } = splitDriverName(profile.name);
  const racingNum = Number(profile.driver_number) || bio?.number || '';

  const sprintWins = progression.filter((r) => Number(r.sprint_position) === 1).length;
  const scoringRounds = progression.filter(
    (r) => (Number(r.race_points) || 0) > 0 || (Number(r.sprint_points) || 0) > 0,
  ).length;
  const sprintParticipation = progression.filter((r) => sprintBadgeLabel(r) !== null).length;

  const champCompletedRaw = toNumber(championship?.total_completed_rounds, 0);
  const completedRounds = champCompletedRaw > 0 ? champCompletedRaw : progression.length;

  const safeTeam = profile.team ?? '';
  const safeName = profile.name ?? '';
  const profileTeamKey = resolveTeamAssetKey(safeTeam);
  const matchedTeam = (championship?.teams ?? []).find(
    (t) =>
      resolveTeamAssetKey(t.name) === profileTeamKey ||
      (safeTeam !== '' && t.name.toLowerCase() === safeTeam.toLowerCase()),
  );
  const teamSlug = matchedTeam?.id ?? safeTeam.toLowerCase().replace(/\s+/g, '_');

  const kpiCards: HeroKpiCard[] = [
    {
      label: 'Championship',
      value: formatOrdinal(profile.position),
      sub: `${activeYear} season`,
      icon: <Trophy size={13} className="text-neutral-400" aria-hidden="true" />,
      accent: profile.position === 1 ? 'text-amber-300' : 'text-chalk',
    },
    {
      label: 'Points',
      value: formatPoints(profile.points),
      sub: completedRounds > 0 ? `after ${completedRounds} rounds` : `${activeYear} total`,
      icon: <Award size={13} className="text-neutral-400" aria-hidden="true" />,
      accent: 'text-chalk',
    },
    {
      label: 'Wins',
      value: profile.wins ?? 0,
      sub: sprintWins > 0 ? `+${sprintWins} sprint${sprintWins > 1 ? 's' : ''}` : 'Grand Prix wins',
      icon: <Flag size={13} className="text-neutral-400" aria-hidden="true" />,
      accent: 'text-chalk',
    },
    {
      label: 'Podiums',
      value: profile.podiums ?? 0,
      sub: 'Top-3 finishes',
      icon: <Award size={13} className="text-neutral-400" aria-hidden="true" />,
      accent: 'text-chalk',
    },
    {
      label: 'Pole positions',
      value: profile.poles ?? 0,
      sub: 'from qualifying P1',
      icon: <Flag size={13} className="text-neutral-400" aria-hidden="true" />,
      accent: 'text-chalk',
    },
    {
      label: 'Best finish',
      value: profile.best_finish ? formatOrdinal(profile.best_finish) : '-',
      sub: `${progression.length} starts`,
      icon: <BarChart2 size={13} className="text-neutral-400" aria-hidden="true" />,
      accent: 'text-chalk',
    },
  ];

  const dnfDetails = profile.dnf_details ?? [];
  const dnsDetails = profile.dns_details ?? [];
  const dnfTotal = Number(profile.dnfs) || 0;
  const dnsTotal = Number(profile.dnss) || 0;

  // Leaderboard adapts to season length: Top 10 early/mocked, full grid once >= 12 rounds
  const allStandings: DriverProfile[] = [...(championship?.drivers ?? [])].sort((a, b) => {
    const pA = typeof a.position === 'number' && a.position > 0 ? a.position : Number.MAX_SAFE_INTEGER;
    const pB = typeof b.position === 'number' && b.position > 0 ? b.position : Number.MAX_SAFE_INTEGER;
    return pA - pB;
  });
  const standingsLimit = progression.length >= 12 ? allStandings.length : 10;
  const topStandings = allStandings.slice(0, standingsLimit);
  const currentInTop10 = topStandings.some(
    (d) =>
      (d.id && d.id === profile.id) ||
      (d.name && safeName !== '' && d.name.toLowerCase() === safeName.toLowerCase()),
  );
  const currentOutsideTop10 = !currentInTop10
    ? allStandings.find(
        (d) =>
          (d.id && d.id === profile.id) ||
          (d.name && safeName !== '' && d.name.toLowerCase() === safeName.toLowerCase()),
      )
    : undefined;

  const driverAge = bio?.birthDate ? calculateAge(bio.birthDate) : null;
  const bornText = bio?.birthDate
    ? `${formatBirthDate(bio.birthDate)}${driverAge !== null ? ` (${driverAge})` : ''}`
    : '-';

  const driverCompareId = profile.id || safeName.toLowerCase().replace(/\s+/g, '_');
  const tmCompareId = tm ? (tm.id || tm.name.toLowerCase().replace(/\s+/g, '_')) : '';
  const compareHref = tmCompareId
    ? `/compare?d1=${encodeURIComponent(driverCompareId)}&d2=${encodeURIComponent(tmCompareId)}`
    : `/compare?d1=${encodeURIComponent(driverCompareId)}`;

  const handleExportCard = async () => {
    const el = document.getElementById('driver-share-card');
    if (!el || exporting) return;
    setExporting(true);
    setExportError(null);
    try {
      const html2canvas = (await import('html2canvas-pro')).default;
      const canvas = await html2canvas(el, {
        backgroundColor: '#08090b',
        scale: 2,
        useCORS: true,
      });
      const safeSlug =
        safeName
          .replace(/[^a-z0-9_-]+/gi, '_')
          .replace(/^_+|_+$/g, '')
          .slice(0, 40) || 'Driver';
      const link = document.createElement('a');
      link.href = canvas.toDataURL('image/png');
      link.download = `ANALYZIZ_${safeSlug}_${activeYear}.png`;
      link.click();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to render driver share card.';
      setExportError(`Share card export failed: ${msg}`);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="bg-tarmac min-h-screen text-chalk font-sans">
      <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 xl:px-10 py-6 md:py-8 xl:py-10 space-y-6">
        {/* Breadcrumb Navigation & Pit Wall Quick Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-xs font-mono text-neutral-400">
            <Link to="/" className="hover:text-chalk transition-colors">
              Home
            </Link>
            <span aria-hidden="true">›</span>
            <Link
              to="/drivers"
              viewTransition
              onMouseEnter={() => preloadRouteChunk('/drivers')}
              onClick={() => applyNavigationDirection(`/driver/${id}`, '/drivers')}
              className="hover:text-chalk transition-colors"
            >
              Drivers
            </Link>
            <span aria-hidden="true">›</span>
            <span className="text-chalk font-bold">{profile.name}</span>
            {isFallbackSeason && (
              <span className="ml-1 px-2 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider rounded-xs bg-amber-500/15 border border-amber-400/35 text-amber-300">
                {currentYear} Pre-Season · {activeYear} Final
              </span>
            )}
          </nav>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
            <Link
              to={compareHref}
              className="inline-flex min-h-11 sm:min-h-0 sm:h-9 shrink-0 whitespace-nowrap items-center justify-center gap-1.5 px-3 rounded-xs bg-[#0b0d10] hover:bg-[#13161b] border border-white/15 hover:border-white/30 text-xs font-mono font-bold uppercase tracking-wider text-neutral-200 hover:text-white transition-colors"
            >
              <GitCompareArrows size={13} className="text-red-400" aria-hidden="true" />
              <span>Compare H2H</span>
            </Link>
            <button
              type="button"
              onClick={handleExportCard}
              disabled={exporting}
              className="inline-flex min-h-11 sm:min-h-0 sm:h-9 shrink-0 whitespace-nowrap items-center justify-center gap-1.5 px-3 rounded-xs bg-[#0b0d10] hover:bg-[#13161b] border border-white/15 hover:border-white/30 text-xs font-mono font-bold uppercase tracking-wider text-neutral-200 hover:text-white transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Download size={13} className="text-red-400" aria-hidden="true" />
              <span>{exporting ? 'Exporting...' : 'Share Card'}</span>
            </button>
          </div>
        </div>

        {exportError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xs border border-red-500/40 bg-red-950/30 px-4 py-3 text-xs text-red-200"
          >
            <span className="inline-flex items-center gap-2 font-semibold">
              <AlertTriangle size={14} className="text-red-400 shrink-0" aria-hidden="true" />
              {exportError}
            </span>
            <button
              type="button"
              onClick={() => setExportError(null)}
              className="min-h-9 px-2.5 rounded-xs border border-red-400/35 bg-red-600/20 hover:bg-red-600/35 text-[11px] font-mono font-bold uppercase tracking-wider text-red-100 transition-colors cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Split 2-Column Hero Section */}
        <section
          id="driver-share-card"
          className="pit-panel rounded-xs border-l-2 overflow-hidden relative"
          style={{ borderLeftColor: teamColor }}
        >
          <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 px-5 pt-6 sm:px-8 sm:pt-8 items-end">
            {/* Left Info + 6 KPIs */}
            <div className="lg:col-span-7 space-y-5 pb-6 sm:pb-8">
              <div>
                <div className="flex flex-wrap items-center gap-3 mb-3 text-xs sm:text-sm font-medium text-neutral-300">
                  {bio && (
                    <>
                      <span className="inline-flex items-center gap-2">
                        <CountryFlag
                          code={bio.countryCode}
                          className="w-5 h-3.5 rounded-[2px] object-cover ring-1 ring-white/15"
                        />
                        <span>{bio.nationality}</span>
                      </span>
                      <span className="text-neutral-600" aria-hidden="true">
                        ·
                      </span>
                    </>
                  )}
                  <Link
                    to={`/team/${encodeURIComponent(teamSlug)}`}
                    className="inline-flex items-center gap-2 hover:text-white transition-colors"
                  >
                    <span
                      className="w-[3px] h-4 rounded-none"
                      style={{ backgroundColor: teamColor }}
                      aria-hidden="true"
                    />
                    <span className="font-bold text-chalk">{profile.team}</span>
                  </Link>
                </div>

                <h1 aria-label={profile.name} className="leading-none">
                  {firstName && (
                    <span className="block text-xl sm:text-3xl font-semibold text-neutral-300 tracking-tight mb-1">
                      {firstName}{' '}
                    </span>
                  )}
                  <span className="block text-4xl min-[400px]:text-5xl sm:text-6xl md:text-7xl font-black italic font-display tracking-tight text-chalk pr-2 wrap-break-word">
                    {lastName || profile.name}
                  </span>
                </h1>

                {racingNum !== '' && (
                  <div
                    className="mt-2 text-3xl sm:text-4xl md:text-5xl font-black italic font-mono tracking-tight tabular-nums pr-1"
                    style={{ color: teamColor }}
                  >
                    {racingNum}
                  </div>
                )}
              </div>

              {/* 6 KPI Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-px bg-white/10 border border-white/10 rounded-xs overflow-hidden">
                {kpiCards.map((kpi) => (
                  <div
                    key={kpi.label}
                    className="bg-[#08090b] px-4 py-3"
                  >
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-neutral-400 mb-1.5">
                      {kpi.icon}
                      <span>{kpi.label}</span>
                    </div>
                    <div
                      className={`text-2xl sm:text-3xl font-black tracking-tight tabular-nums ${kpi.accent ?? 'text-chalk'}`}
                    >
                      {kpi.value}
                    </div>
                    <div className="text-[11px] font-mono text-neutral-400 mt-1">{kpi.sub}</div>
                  </div>
                ))}
              </div>

              {/* Compact Reliability & Pace Bar */}
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                <span className="inline-flex min-h-11 sm:min-h-0 sm:h-8 items-center px-3 rounded-xs bg-[#08090b] border border-white/10 text-neutral-300 tabular-nums">
                  Avg. Finish:&nbsp;
                  <strong className="text-chalk">
                    {profile.avg_finish ? `P${profile.avg_finish}` : '-'}
                  </strong>
                </span>
                <button
                  type="button"
                  disabled={dnfTotal <= 0}
                  onClick={() => dnfTotal > 0 && setIncidentModal('dnf')}
                  title={incidentTooltip(dnfDetails)}
                  className={`inline-flex min-h-11 sm:min-h-0 sm:h-8 items-center px-3 rounded-xs border tabular-nums transition-colors ${
                    dnfTotal > 0
                      ? 'bg-red-500/10 border-red-500/30 text-red-300 hover:border-red-400 cursor-pointer'
                      : 'bg-[#08090b] border-white/10 text-neutral-400 cursor-default'
                  }`}
                >
                  DNFs:&nbsp;<strong className="text-chalk">{dnfTotal}</strong>
                  {dnfTotal > 0 && (
                    <span className="ml-1.5 text-[10px] text-neutral-400">
                      ({incidentBreakdownLabel(Number(profile.race_dnfs) || 0, Number(profile.sprint_dnfs) || 0)})
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  disabled={dnsTotal <= 0}
                  onClick={() => dnsTotal > 0 && setIncidentModal('dns')}
                  title={incidentTooltip(dnsDetails)}
                  className={`inline-flex min-h-11 sm:min-h-0 sm:h-8 items-center px-3 rounded-xs border tabular-nums transition-colors ${
                    dnsTotal > 0
                      ? 'bg-orange-500/10 border-orange-500/30 text-orange-300 hover:border-orange-400 cursor-pointer'
                      : 'bg-[#08090b] border-white/10 text-neutral-400 cursor-default'
                  }`}
                >
                  DNSs:&nbsp;<strong className="text-chalk">{dnsTotal}</strong>
                </button>
              </div>
            </div>

            {/* Right Portrait Cutout (Waist-up broadcast framing) */}
            <div className="lg:col-span-5 relative h-[280px] sm:h-[340px] lg:h-[380px] overflow-hidden flex items-start justify-center">
              <DriverPortrait
                codeOrName={codeOrName}
                name={profile.name}
                teamColor={teamColor}
                variant="cutout"
                pose="front"
                priority
                className="relative z-10 min-h-full w-full max-w-[380px] border-0"
                imgClassName="h-[195%] object-top!"
              />
            </div>
          </div>
        </section>

        {/* Row 1: About Driver (8 cols) ↔ Team Car Card (4 cols) */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
          <section className="xl:col-span-8 pit-panel rounded-xs p-5 sm:p-6 h-full flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2.5 mb-4">
                <User size={16} className="text-red-400" aria-hidden="true" />
                <h2 className="text-lg sm:text-xl font-black tracking-tight text-chalk">
                  About {profile.name}
                </h2>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-white/10 border border-white/10 rounded-xs overflow-hidden">
                <div className="bg-[#08090b] px-4 py-3">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-neutral-400 mb-1">
                    {bio && (
                      <CountryFlag
                        code={bio.countryCode}
                        className="w-3.5 h-2.5 rounded-[1px] object-cover"
                      />
                    )}
                    <span>Country</span>
                  </div>
                  <div className="text-sm font-bold text-chalk">{bio?.nationality ?? '-'}</div>
                </div>
                <div className="bg-[#08090b] px-4 py-3">
                  <div className="text-[11px] font-medium text-neutral-400 mb-1">Born</div>
                  <div className="text-sm font-bold text-chalk tabular-nums">{bornText}</div>
                </div>
                <div className="bg-[#08090b] px-4 py-3">
                  <div className="text-[11px] font-medium text-neutral-400 mb-1">F1 debut</div>
                  <div className="text-sm font-bold text-chalk tabular-nums">{bio?.debutYear ?? '-'}</div>
                </div>
                <div className="bg-[#08090b] px-4 py-3">
                  <div className="text-[11px] font-medium text-neutral-400 mb-1">
                    World titles
                  </div>
                  <div className="text-sm font-bold text-chalk tabular-nums">{bio?.worldTitles ?? '-'}</div>
                </div>
              </div>
            </div>

            <div className="mt-5 space-y-2 text-sm text-neutral-300 leading-relaxed">
              <p>
                {profile.name} drives for <strong className="text-chalk">{profile.team}</strong> in the{' '}
                {activeYear} Formula 1 season, {formatOrdinal(profile.position)} in the championship on{' '}
                <strong className="text-chalk">{formatPoints(profile.points)}</strong> points.
              </p>
              <p>
                In {progression.length} starts, {lastName || profile.name} has{' '}
                {profile.wins ?? 0} wins, {profile.podiums ?? 0} podiums, and{' '}
                {profile.poles ?? 0} poles, with a best finish of{' '}
                {profile.best_finish ? formatOrdinal(profile.best_finish) : '-'}.
              </p>
              <p className="text-neutral-400">
                {scoringRounds} of {progression.length} rounds have scored points
                {sprintParticipation > 0
                  ? `, and ${sprintParticipation} sprint rounds have added to the total.`
                  : '.'}
              </p>
            </div>
          </section>

          <Link
            to={`/team/${encodeURIComponent(teamSlug)}`}
            viewTransition
            onMouseEnter={() => preloadRouteChunk(`/team/${encodeURIComponent(teamSlug)}`)}
            onClick={() => applyNavigationDirection(`/driver/${id}`, `/team/${encodeURIComponent(teamSlug)}`)}
            className="xl:col-span-4 group pit-panel rounded-xs border-l-2 p-5 sm:p-6 h-full flex flex-col justify-between hover:border-white/25 transition-colors"
            style={{ borderLeftColor: teamColor }}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="pit-kicker text-neutral-400 block mb-1">TEAM</span>
                <h2 className="text-xl font-black italic font-display tracking-tight text-chalk group-hover:text-red-400 transition-colors pr-1">
                  {profile.team}
                </h2>
              </div>
              {teamLogo && (
                <img
                  src={teamLogo}
                  alt=""
                  width={40}
                  height={32}
                  loading="lazy"
                  decoding="async"
                  className={`h-8 w-auto object-contain opacity-90 ${getTeamLogoToneClass(profile.team)}`}
                />
              )}
            </div>

            <div className="my-3 flex-1 flex items-center justify-center rounded-xs bg-[#08090b] border border-white/10 px-4 py-3">
              <TeamCarImage
                teamName={profile.team}
                imgClassName="max-h-24 mx-auto"
              />
            </div>

            <div className="pt-3 border-t border-white/10 flex items-center justify-between text-xs font-mono font-bold uppercase tracking-wider text-neutral-300 group-hover:text-chalk">
              <span>View team</span>
              <ArrowUpRight size={14} className="text-neutral-400 group-hover:text-chalk transition-colors" aria-hidden="true" />
            </div>
          </Link>
        </div>

        {/* Main 8 + 4 Grid: Results + Chart (Left) ↔ Teammate H2H + Standings (Right) */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
          {/* Left Column (8 cols): Results Table + Points Progression */}
          <div className="xl:col-span-8 flex flex-col gap-6">
            {/* Season Results Table */}
            <section className="pit-panel rounded-xs overflow-hidden">
              <div className="px-4 sm:px-5 min-h-13 py-2.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg sm:text-xl font-black tracking-tight flex items-center gap-2.5 text-chalk">
                  <Flag size={18} className="text-red-500" aria-hidden="true" />
                  {activeYear} results
                </h2>
                <span className="text-xs text-neutral-400 font-mono tabular-nums">
                  {progression.length} Races Completed
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-[#08090b] text-neutral-400 text-[11px] font-mono font-black uppercase tracking-wider text-left border-b border-white/10 whitespace-nowrap">
                    <tr className="h-9">
                      <th className="py-2 px-3 sm:px-4 w-14 sm:w-16 text-center">Round</th>
                      <th className="py-2 px-3 sm:px-4">Grand Prix</th>
                      <th className="py-2 px-3 sm:px-4 text-right">Grid</th>
                      <th className="py-2 px-3 sm:px-4 text-right">Finish</th>
                      <th className="py-2 px-3 sm:px-4 text-right">Sprint</th>
                      <th className="py-2 px-3 sm:px-4 text-right">Pts</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.07]">
                    {progression.map((row) => {
                      const gridPos = Number(row.grid_position) || 0;
                      const roundPts = toNumber(row.points, 0);
                      const gpFlagCode = getCountryCode({
                        location: row.location,
                        name: row.race_name,
                      });
                      const sprintBadge = sprintBadgeLabel(row);
                      const sprintCell =
                        row.sprint_position != null && row.sprint_position !== ''
                          ? String(row.sprint_position)
                          : '-';

                      return (
                        <tr key={row.round} className="hover:bg-[#13161b] transition-colors">
                          <td className="py-2.5 px-3 sm:px-4 text-center font-mono font-bold text-neutral-400 tabular-nums whitespace-nowrap">
                            {row.round}
                          </td>
                          <td className="py-2.5 px-3 sm:px-4 whitespace-nowrap">
                            <Link
                              to={`/race/${activeYear}/${row.round}`}
                              className="inline-flex items-center gap-2.5 font-bold text-chalk hover:text-red-400 transition-colors py-0.5"
                            >
                              {gpFlagCode && (
                                <CountryFlag
                                  code={gpFlagCode}
                                  className="w-4 h-3 rounded-[2px] object-cover shrink-0 ring-1 ring-white/15"
                                />
                              )}
                              <span>{row.race_name}</span>
                            </Link>
                            {sprintBadge && (
                              <span className="ml-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-xs text-[10px] font-mono font-bold bg-orange-500/10 text-orange-300 border border-orange-500/30">
                                <Zap size={9} aria-hidden="true" />
                                SPRINT
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 sm:px-4 text-right font-mono text-neutral-300 tabular-nums whitespace-nowrap">
                            {gridPos > 0 ? gridPos : '-'}
                          </td>
                          <td className="py-2.5 px-3 sm:px-4 text-right whitespace-nowrap">
                            <span
                              title={`Started ${gridPos > 0 ? `P${gridPos}` : 'Pitlane/DNS'} • ${row.status ?? ''}`}
                            >
                              {renderFinishBadge(row.position)}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 sm:px-4 text-right font-mono text-neutral-400 tabular-nums whitespace-nowrap">
                            {sprintCell}
                          </td>
                          <td className="py-2.5 px-3 sm:px-4 text-right font-mono font-black text-chalk tabular-nums whitespace-nowrap">
                            {formatPoints(roundPts)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Points Progression Chart */}
            <section className="pit-panel rounded-xs p-4 sm:p-6 flex-1 flex flex-col justify-between">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg sm:text-xl font-black tracking-tight flex items-center gap-2.5 text-chalk">
                  <TrendingUp className="text-amber-400" size={20} aria-hidden="true" />
                  Points Progression
                </h2>
                <span className="text-xs text-neutral-400 font-mono">Cumulative PTS by Round</span>
              </div>

              <div className="h-[260px] w-full min-w-0 mt-4">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={progression} margin={{ top: 10, right: 20, left: 0, bottom: 10 }}>
                    <defs>
                      <linearGradient id="colorPts" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={teamColor} stopOpacity={0.22} />
                        <stop offset="95%" stopColor={teamColor} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.07)" vertical={false} />
                    <XAxis dataKey="location" stroke="rgba(255,255,255,0.15)" tick={{ fill: '#9ca3af', fontSize: 11 }} tickLine={false} axisLine={false} />
                    <YAxis stroke="rgba(255,255,255,0.15)" tick={{ fill: '#9ca3af', fontSize: 11 }} tickLine={false} axisLine={false} />
                    <RechartsTooltip
                      contentStyle={{
                        backgroundColor: '#0b0d10',
                        border: '1px solid rgba(255,255,255,0.14)',
                        borderRadius: '2px',
                        boxShadow: 'none',
                        color: '#eef0f2',
                        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                        fontSize: '12px',
                      }}
                      formatter={(val) => [`${val} PTS`, 'Cumulative Points']}
                      labelFormatter={(loc, items) => {
                        const row = items?.[0]?.payload;
                        return row ? `${row.race_name} (Finish: ${positionLabel(row.position)}, +${row.points} pts)` : loc;
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="cumulative_points"
                      stroke={teamColor}
                      strokeWidth={2.5}
                      fillOpacity={1}
                      fill="url(#colorPts)"
                      activeDot={{ r: 5, stroke: '#08090b', strokeWidth: 2, fill: teamColor }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          {/* Right Sidebar (4 cols): Teammate H2H + Standings */}
          <aside className="xl:col-span-4 flex flex-col gap-6">
            {/* Teammate Head-to-Head */}
            {tm && (
              <section className="pit-panel rounded-xs p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-black tracking-tight flex items-center gap-2 text-chalk">
                    <Users className="text-red-500 shrink-0" size={16} aria-hidden="true" />
                    <span>Teammate Head-to-Head</span>
                  </h2>
                  <Link
                    to={compareHref}
                    className="inline-flex min-h-11 sm:min-h-0 sm:h-8 shrink-0 whitespace-nowrap items-center gap-1.5 px-2.5 rounded-xs bg-[#08090b] hover:bg-white/[0.05] border border-white/15 hover:border-white/25 text-[11px] font-mono font-bold uppercase tracking-wider text-neutral-200 hover:text-white transition-colors"
                  >
                    <GitCompareArrows size={12} className="text-red-400" aria-hidden="true" />
                    <span>Compare vs {tm.name.split(' ').pop()}</span>
                    <ArrowUpRight size={11} className="text-neutral-400" aria-hidden="true" />
                  </Link>
                </div>

                <Link
                  to={`/driver/${encodeURIComponent(tm.id || tm.name.toLowerCase().replace(/\s+/g, '_'))}`}
                  className="inline-flex items-center gap-2 text-xs font-mono font-bold text-neutral-300 hover:text-chalk transition-colors mt-2.5"
                >
                  <DriverPortrait
                    codeOrName={tm.abbreviation || tm.name}
                    name={tm.name}
                    teamColor={teamColor}
                    variant="avatar"
                    className="w-6 h-6 text-[10px]"
                  />
                  <span>
                    vs {tm.name} (#{tm.driver_number})
                  </span>
                </Link>

                <div className="mt-4 grid grid-cols-1 gap-px bg-white/10 border border-white/10 rounded-xs overflow-hidden">
                  <div className="bg-[#08090b] p-3.5">
                    <div className="flex justify-between items-center gap-2 text-xs font-bold mb-2 tabular-nums">
                      <span className="truncate" style={{ color: teamColor }}>
                        {lastName || profile.name} ({tm.quali_h2h?.driver_ahead ?? 0})
                      </span>
                      <span className="text-neutral-400 uppercase text-[10px] font-mono tracking-wider shrink-0">
                        Qualifying
                      </span>
                      <span className="text-neutral-300 truncate text-right">
                        ({tm.quali_h2h?.teammate_ahead ?? 0}) {tm.name.split(' ').pop()}
                      </span>
                    </div>
                    <div className="w-full bg-[#13161b] rounded-none h-2 overflow-hidden flex">
                      <div
                        className="h-full transition-[width] duration-500"
                        style={{ width: `${qualiH2HPct}%`, backgroundColor: teamColor }}
                      />
                      <div
                        className="h-full bg-neutral-600 transition-[width] duration-500"
                        style={{ width: `${100 - qualiH2HPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="bg-[#08090b] p-3.5">
                    <div className="flex justify-between items-center gap-2 text-xs font-bold mb-2 tabular-nums">
                      <span className="truncate" style={{ color: teamColor }}>
                        {lastName || profile.name} ({tm.race_h2h?.driver_ahead ?? 0})
                      </span>
                      <span className="text-neutral-400 uppercase text-[10px] font-mono tracking-wider shrink-0">
                        Race Finish
                      </span>
                      <span className="text-neutral-300 truncate text-right">
                        ({tm.race_h2h?.teammate_ahead ?? 0}) {tm.name.split(' ').pop()}
                      </span>
                    </div>
                    <div className="w-full bg-[#13161b] rounded-none h-2 overflow-hidden flex">
                      <div
                        className="h-full transition-[width] duration-500"
                        style={{ width: `${raceH2HPct}%`, backgroundColor: teamColor }}
                      />
                      <div
                        className="h-full bg-neutral-600 transition-[width] duration-500"
                        style={{ width: `${100 - raceH2HPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* Compact Standings Leaderboard */}
            <section className="pit-panel rounded-xs overflow-hidden flex-1 flex flex-col">
              <div className="px-4 sm:px-5 min-h-13 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
                <h2 className="text-base font-black tracking-tight flex items-center gap-2 text-chalk">
                  <BarChart2 size={16} className="text-neutral-400" aria-hidden="true" />
                  Standings
                </h2>
                <Link to="/drivers" className="min-h-11 sm:min-h-0 inline-flex items-center text-[11px] font-mono text-neutral-400 hover:text-chalk transition-colors">
                  All drivers →
                </Link>
              </div>

              {topStandings.length > 0 ? (
                <div className="flex-1 flex flex-col">
                  <div className="grid grid-cols-[24px_1fr_auto] gap-2 px-4 h-9 items-center bg-[#08090b] text-[11px] font-mono font-black uppercase tracking-wider text-neutral-400 border-b border-white/10 shrink-0">
                    <span>Pos</span>
                    <span>Driver</span>
                    <span className="text-right">Pts</span>
                  </div>
                  <div className="divide-y divide-white/[0.07]">
                    {topStandings.map((dr, idx) => {
                      const drCode = dr.abbreviation || dr.code || dr.name;
                      const drColor = getDriverColor(drCode, dr.team);
                      const drSlug = dr.id || dr.name?.toLowerCase().replace(/\s+/g, '_') || `dr_${idx}`;
                      const isActive =
                        (dr.id && dr.id === profile.id) ||
                        (dr.name && dr.name.toLowerCase() === profile.name.toLowerCase());
                      const { lastName: drLast } = splitDriverName(dr.name);
                      return (
                        <Link
                          key={drSlug}
                          to={`/driver/${encodeURIComponent(drSlug)}`}
                          className={`grid grid-cols-[24px_1fr_auto] items-center gap-2 px-4 min-h-11 py-2 transition-colors ${
                            isActive
                              ? 'bg-white/[0.06]'
                              : 'hover:bg-[#13161b]'
                          }`}
                        >
                          <span className="text-xs font-mono font-bold text-neutral-400 tabular-nums">
                            {dr.position ?? idx + 1}
                          </span>
                          <div className="flex items-center gap-2.5 min-w-0 leading-tight">
                            <span
                              className="w-[3px] h-5 rounded-none shrink-0"
                              style={{ backgroundColor: drColor }}
                              aria-hidden="true"
                            />
                            <DriverPortrait
                              codeOrName={drCode}
                              name={dr.name}
                              teamColor={drColor}
                              variant="avatar"
                              className="w-6 h-6 shrink-0 text-[10px]"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-chalk truncate leading-tight">
                                {drLast || dr.name}
                              </div>
                              <div className="text-[10px] text-neutral-400 truncate leading-tight">{dr.team}</div>
                            </div>
                          </div>
                          <span className="text-xs font-mono font-black text-chalk tabular-nums">
                            {formatPoints(dr.points)}
                          </span>
                        </Link>
                      );
                    })}
                  </div>

                  {currentOutsideTop10 && (
                    <div className="border-t-2 border-white/15 grid grid-cols-[24px_1fr_auto] items-center gap-2 px-4 py-1.5 bg-white/[0.06]">
                      <span className="text-xs font-mono font-bold text-neutral-300 tabular-nums">
                        {currentOutsideTop10.position ?? profile.position}
                      </span>
                      <div className="flex items-center gap-2.5 min-w-0 leading-tight">
                        <span
                          className="w-[3px] h-5 rounded-none shrink-0"
                          style={{ backgroundColor: teamColor }}
                          aria-hidden="true"
                        />
                        <DriverPortrait
                          codeOrName={codeOrName}
                          name={profile.name}
                          teamColor={teamColor}
                          variant="avatar"
                          className="w-6 h-6 shrink-0 text-[10px]"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-chalk truncate leading-tight">
                            {lastName || profile.name}
                          </div>
                          <div className="text-[10px] text-neutral-400 truncate leading-tight">{profile.team}</div>
                        </div>
                      </div>
                      <span className="text-xs font-mono font-black text-chalk tabular-nums">
                        {formatPoints(currentOutsideTop10.points ?? profile.points)}
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <p className="p-5 text-xs text-neutral-400">Standings unavailable right now.</p>
              )}
            </section>
          </aside>
        </div>

        {/* Incident breakdown modal (DNFs / DNSs) */}
        {incidentModal && (
          <IncidentBreakdownModal
            kind={incidentModal}
            incidents={incidentModal === 'dnf' ? dnfDetails : dnsDetails}
            onClose={() => setIncidentModal(null)}
            year={activeYear}
          />
        )}
      </div>
    </div>
  );
};

export default DriverProfilePage;
