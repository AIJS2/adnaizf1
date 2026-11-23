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
import {
  fetchChampionship,
  fetchDriverProfile,
  type ChampionshipPayload,
  type DriverProfilePayload,
} from '../services/api';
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

  const { data: profile, isLoading: loading, error } = useQuery<DriverProfilePayload | null>({
    queryKey: ['driverProfile', currentYear, id],
    queryFn: ({ signal }) => fetchDriverProfile(currentYear, id as string, signal),
    enabled: !!id,
  });

  const { data: championship } = useQuery<ChampionshipPayload | null>({
    queryKey: ['championship', currentYear],
    queryFn: async ({ signal }) => {
      try {
        return await fetchChampionship(currentYear, signal);
      } catch {
        return null;
      }
    },
    staleTime: 5 * 60 * 1000,
  });

  const [incidentModal, setIncidentModal] = useState<'dnf' | 'dns' | null>(null);
  const [exporting, setExporting] = useState(false);
  useDocumentTitle(profile?.name ? `${profile.name} · Driver Profile` : 'Driver Profile');

  const codeOrName = profile ? profile.abbreviation || profile.name : '';
  const teamColor = profile ? getDriverColor(codeOrName, profile.team) : '#e10600';
  const teamLogo = profile ? teamLogos[profile.team] : null;
  const bio = profile ? getDriverBio(codeOrName) ?? getDriverBio(profile.name) : null;

  if (loading) {
    return (
      <div className="bg-tarmac min-h-screen text-chalk font-sans">
        <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 xl:px-10 py-6 md:py-8 xl:py-10">
          <div className="motion-safe:animate-pulse space-y-8 w-full" role="status" aria-label="Loading driver profile">
            <div className="h-80 bg-neutral-900/70 border border-white/10 rounded-2xl w-full" />
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              <div className="xl:col-span-8 h-96 bg-neutral-900/70 border border-white/10 rounded-2xl" />
              <div className="xl:col-span-4 h-96 bg-neutral-900/70 border border-white/10 rounded-2xl" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="bg-tarmac min-h-screen text-chalk font-sans">
        <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 xl:px-10 py-10 text-center">
          <AlertTriangle className="text-red-500 mx-auto mb-4" size={48} aria-hidden="true" />
          <h1 className="text-3xl font-black mb-2">Driver Not Found</h1>
          <p className="text-neutral-400 mb-6">{error?.message || 'Could not load data for this driver.'}</p>
          <Link
            to="/drivers"
            className="inline-flex items-center gap-2 px-6 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-full font-bold text-sm transition-colors"
          >
            <ArrowLeft size={16} aria-hidden="true" /> Back to Drivers
          </Link>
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
      sub: `${currentYear} season`,
      icon: <Trophy size={13} className="text-neutral-400" aria-hidden="true" />,
      accent: profile.position === 1 ? 'text-amber-300' : 'text-chalk',
    },
    {
      label: 'Points',
      value: formatPoints(profile.points),
      sub: completedRounds > 0 ? `after ${completedRounds} rounds` : `${currentYear} total`,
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

  // Compact sidebar leaderboard: top 10 + current driver if P11+
  const allStandings: DriverProfile[] = [...(championship?.drivers ?? [])].sort((a, b) => {
    const pA = typeof a.position === 'number' && a.position > 0 ? a.position : Number.MAX_SAFE_INTEGER;
    const pB = typeof b.position === 'number' && b.position > 0 ? b.position : Number.MAX_SAFE_INTEGER;
    return pA - pB;
  });
  const topStandings = allStandings.slice(0, 10);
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
    try {
      const html2canvas = (await import('html2canvas')).default;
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
      link.download = `ANALYZIZ_${safeSlug}_${currentYear}.png`;
      link.click();
    } catch (err: unknown) {
      console.error('Driver card export failed', err);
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
          </nav>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={compareHref}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0b0d10] hover:bg-neutral-900 border border-white/10 hover:border-red-500/40 text-xs font-mono font-bold text-neutral-200 hover:text-white transition-colors"
            >
              <GitCompareArrows size={13} className="text-red-400" aria-hidden="true" />
              <span>Compare H2H</span>
            </Link>
            <button
              type="button"
              onClick={handleExportCard}
              disabled={exporting}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0b0d10] hover:bg-neutral-900 border border-white/10 hover:border-cyan-500/40 text-xs font-mono font-bold text-neutral-200 hover:text-white transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Download size={13} className="text-cyan-400" aria-hidden="true" />
              <span>{exporting ? 'Exporting...' : 'Share Card'}</span>
            </button>
          </div>
        </div>

        {/* Split 2-Column Hero Section */}
        <section id="driver-share-card" className="pit-panel rounded-2xl overflow-hidden relative">
          <div className="h-0.5 w-full bg-red-600 absolute top-0 left-0 right-0 z-20" aria-hidden="true" />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-16 w-[520px] h-[520px] rounded-full blur-[120px] opacity-25"
            style={{ backgroundColor: teamColor }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-[0.025]"
            style={{
              backgroundImage: 'linear-gradient(45deg, #ffffff 1px, transparent 1px)',
              backgroundSize: '20px 20px',
            }}
          />

          <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 p-6 sm:p-8 md:p-10 items-end">
            {/* Left Info + 6 KPIs */}
            <div className="lg:col-span-7 space-y-6">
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
                      className="w-[3px] h-4 rounded-full"
                      style={{ backgroundColor: teamColor }}
                      aria-hidden="true"
                    />
                    <span className="font-bold text-chalk">{profile.team}</span>
                  </Link>
                </div>

                <h1 aria-label={profile.name} className="leading-none">
                  {firstName && (
                    <span className="block text-2xl sm:text-3xl font-semibold text-neutral-300 tracking-tight mb-1">
                      {firstName}{' '}
                    </span>
                  )}
                  <span className="block text-5xl sm:text-6xl md:text-7xl font-black italic font-display tracking-tight text-chalk">
                    {lastName || profile.name}
                  </span>
                </h1>

                {racingNum !== '' && (
                  <div
                    className="mt-2 text-3xl sm:text-4xl md:text-5xl font-black italic font-mono tracking-tight tabular-nums"
                    style={{ color: teamColor }}
                  >
                    {racingNum}
                  </div>
                )}
              </div>

              {/* 6 KPI Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {kpiCards.map((kpi) => (
                  <div
                    key={kpi.label}
                    className="rounded-xl border border-white/10 bg-[#0b0d10]/85 px-4 py-3.5"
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
              <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono">
                <span className="px-3 py-1.5 rounded-lg bg-[#0b0d10]/80 border border-white/10 text-neutral-300 tabular-nums">
                  Avg. Finish:{' '}
                  <strong className="text-chalk">
                    {profile.avg_finish ? `P${profile.avg_finish}` : '-'}
                  </strong>
                </span>
                <button
                  type="button"
                  disabled={dnfTotal <= 0}
                  onClick={() => dnfTotal > 0 && setIncidentModal('dnf')}
                  title={incidentTooltip(dnfDetails)}
                  className={`px-3 py-1.5 rounded-lg border tabular-nums transition-colors ${
                    dnfTotal > 0
                      ? 'bg-red-500/10 border-red-500/30 text-red-300 hover:border-red-400 cursor-pointer'
                      : 'bg-[#0b0d10]/80 border-white/10 text-neutral-400 cursor-default'
                  }`}
                >
                  DNFs: <strong className="text-chalk">{dnfTotal}</strong>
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
                  className={`px-3 py-1.5 rounded-lg border tabular-nums transition-colors ${
                    dnsTotal > 0
                      ? 'bg-orange-500/10 border-orange-500/30 text-orange-300 hover:border-orange-400 cursor-pointer'
                      : 'bg-[#0b0d10]/80 border-white/10 text-neutral-400 cursor-default'
                  }`}
                >
                  DNSs: <strong className="text-chalk">{dnsTotal}</strong>
                </button>
              </div>
            </div>

            {/* Right Portrait Cutout */}
            <div className="lg:col-span-5 relative flex items-end justify-center min-h-[280px] sm:min-h-[360px] lg:min-h-[420px]">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-4 bottom-0 top-6 rounded-2xl opacity-50"
                style={{
                  backgroundImage: `radial-gradient(circle at 55% 38%, ${teamColor}44, transparent 70%)`,
                }}
              />
              <DriverPortrait
                codeOrName={codeOrName}
                name={profile.name}
                teamColor={teamColor}
                variant="cutout"
                pose="front"
                className="relative z-10 w-full max-w-[380px] h-[300px] sm:h-[380px] lg:h-[430px]"
                imgClassName="w-full h-full object-contain object-bottom"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-20 z-20 bg-linear-to-t from-[#0b0d10] via-[#0b0d10]/70 to-transparent"
              />
            </div>
          </div>
        </section>

        {/* Main 8 + 4 Grid */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left Main Column (8 cols) */}
          <div className="xl:col-span-8 space-y-6">
            {/* About Driver */}
            <section className="pit-panel rounded-2xl p-6 sm:p-7">
              <div className="flex items-center gap-2.5 mb-5">
                <User size={16} className="text-red-400" aria-hidden="true" />
                <h2 className="text-lg sm:text-xl font-black tracking-tight text-chalk">
                  About {profile.name}
                </h2>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
                <div className="rounded-xl border border-white/10 bg-[#0b0d10]/85 px-4 py-3">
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
                <div className="rounded-xl border border-white/10 bg-[#0b0d10]/85 px-4 py-3">
                  <div className="text-[11px] font-medium text-neutral-400 mb-1">Born</div>
                  <div className="text-sm font-bold text-chalk tabular-nums">{bornText}</div>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#0b0d10]/85 px-4 py-3">
                  <div className="text-[11px] font-medium text-neutral-400 mb-1">F1 debut</div>
                  <div className="text-sm font-bold text-chalk tabular-nums">{bio?.debutYear ?? '-'}</div>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#0b0d10]/85 px-4 py-3">
                  <div className="text-[11px] font-medium text-neutral-400 mb-1">
                    World titles · through {currentYear - 1}
                  </div>
                  <div className="text-sm font-bold text-chalk tabular-nums">{bio?.worldTitles ?? '-'}</div>
                </div>
              </div>

              <div className="space-y-2 text-sm text-neutral-300 leading-relaxed">
                <p>
                  {profile.name} drives for <strong className="text-chalk">{profile.team}</strong> in the{' '}
                  {currentYear} Formula 1 season, {formatOrdinal(profile.position)} in the championship on{' '}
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

            {/* 2026 Results Table */}
            <section className="pit-panel rounded-2xl overflow-hidden">
              <div className="p-6 border-b border-white/10 flex items-center justify-between">
                <h2 className="text-lg sm:text-xl font-black tracking-tight flex items-center gap-2.5 text-chalk">
                  <Flag size={18} className="text-red-500" aria-hidden="true" />
                  {currentYear} results
                </h2>
                <span className="text-xs text-neutral-400 font-mono tabular-nums">
                  {progression.length} Races Completed
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-[#0b0d10] text-neutral-400 text-xs uppercase font-semibold text-left border-b border-white/10">
                    <tr>
                      <th className="py-3.5 px-4 w-16 text-center">Round</th>
                      <th className="py-3.5 px-4">Grand Prix</th>
                      <th className="py-3.5 px-4 text-right">Grid</th>
                      <th className="py-3.5 px-4 text-right">Finish</th>
                      <th className="py-3.5 px-4 text-right">Sprint</th>
                      <th className="py-3.5 px-4 text-right">Pts</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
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
                        <tr key={row.round} className="hover:bg-white/[0.03] transition-colors">
                          <td className="py-3.5 px-4 text-center font-mono font-bold text-neutral-400 tabular-nums">
                            {row.round}
                          </td>
                          <td className="py-3.5 px-4">
                            <Link
                              to={`/race/${currentYear}/${row.round}`}
                              className="inline-flex items-center gap-2.5 font-bold text-chalk hover:text-red-400 transition-colors"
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
                          <td className="py-3.5 px-4 text-right font-mono text-neutral-300 tabular-nums">
                            {gridPos > 0 ? gridPos : '-'}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <span
                              title={`Started ${gridPos > 0 ? `P${gridPos}` : 'Pitlane/DNS'} • ${row.status ?? ''}`}
                            >
                              {renderFinishBadge(row.position)}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono text-neutral-400 tabular-nums">
                            {sprintCell}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono font-black text-chalk tabular-nums">
                            {formatPoints(roundPts)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Teammate Head-to-Head */}
            {tm && (
              <section className="pit-panel rounded-2xl p-6">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                  <h2 className="text-lg sm:text-xl font-black tracking-tight flex items-center gap-2.5 text-chalk">
                    <Users className="text-red-500" size={20} aria-hidden="true" />
                    Teammate Head-to-Head Battle
                  </h2>
                  <div className="flex flex-wrap items-center gap-3">
                    <Link
                      to={`/driver/${encodeURIComponent(tm.id || tm.name.toLowerCase().replace(/\s+/g, '_'))}`}
                      className="inline-flex items-center gap-2 text-xs font-mono font-bold text-neutral-300 hover:text-chalk transition-colors"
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
                    <Link
                      to={compareHref}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0b0d10] hover:bg-neutral-900 border border-white/10 hover:border-red-500/40 text-xs font-mono font-bold text-neutral-200 hover:text-white transition-colors"
                    >
                      <GitCompareArrows size={12} className="text-red-400" aria-hidden="true" />
                      <span>Compare vs {tm.name.split(' ').pop()}</span>
                      <ArrowUpRight size={12} className="text-neutral-400" aria-hidden="true" />
                    </Link>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="bg-[#0b0d10]/85 border border-white/10 rounded-xl p-4">
                    <div className="flex justify-between items-center text-xs sm:text-sm font-bold mb-2">
                      <span style={{ color: teamColor }}>
                        {profile.name} ({tm.quali_h2h?.driver_ahead ?? 0})
                      </span>
                      <span className="text-neutral-400 uppercase text-[11px] tracking-wider">Qualifying</span>
                      <span className="text-neutral-300">
                        ({tm.quali_h2h?.teammate_ahead ?? 0}) {tm.name}
                      </span>
                    </div>
                    <div className="w-full bg-neutral-800 rounded-full h-2.5 overflow-hidden flex">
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

                  <div className="bg-[#0b0d10]/85 border border-white/10 rounded-xl p-4">
                    <div className="flex justify-between items-center text-xs sm:text-sm font-bold mb-2">
                      <span style={{ color: teamColor }}>
                        {profile.name} ({tm.race_h2h?.driver_ahead ?? 0})
                      </span>
                      <span className="text-neutral-400 uppercase text-[11px] tracking-wider">Race Finish</span>
                      <span className="text-neutral-300">
                        ({tm.race_h2h?.teammate_ahead ?? 0}) {tm.name}
                      </span>
                    </div>
                    <div className="w-full bg-neutral-800 rounded-full h-2.5 overflow-hidden flex">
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

            {/* Points Progression Chart */}
            <section className="pit-panel rounded-2xl p-6">
              <div className="flex items-center justify-between mb-5">
                <h2 className="text-lg sm:text-xl font-black tracking-tight flex items-center gap-2.5 text-chalk">
                  <TrendingUp className="text-amber-400" size={20} aria-hidden="true" />
                  Points Progression
                </h2>
                <span className="text-xs text-neutral-400 font-mono">Cumulative PTS by Round</span>
              </div>

              <div className="h-[300px] w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={progression} margin={{ top: 10, right: 20, left: 0, bottom: 10 }}>
                    <defs>
                      <linearGradient id="colorPts" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={teamColor} stopOpacity={0.55} />
                        <stop offset="95%" stopColor={teamColor} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#22272f" vertical={false} />
                    <XAxis dataKey="location" stroke="#8b939f" tick={{ fill: '#8b939f', fontSize: 12 }} tickLine={false} axisLine={false} />
                    <YAxis stroke="#8b939f" tick={{ fill: '#8b939f', fontSize: 12 }} tickLine={false} axisLine={false} />
                    <RechartsTooltip
                      contentStyle={{ backgroundColor: '#0b0d10', border: '1px solid #323842', borderRadius: '12px', color: '#eef0f2' }}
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
                      strokeWidth={3.5}
                      fillOpacity={1}
                      fill="url(#colorPts)"
                      activeDot={{ r: 7, stroke: '#08090b', strokeWidth: 2, fill: teamColor }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          {/* Right Sidebar (4 cols) */}
          <aside className="xl:col-span-4 space-y-6">
            {/* Team Card with 2026 F1 Car Side Render */}
            <Link
              to={`/team/${encodeURIComponent(teamSlug)}`}
              viewTransition
              onMouseEnter={() => preloadRouteChunk(`/team/${encodeURIComponent(teamSlug)}`)}
              onClick={() => applyNavigationDirection(`/driver/${id}`, `/team/${encodeURIComponent(teamSlug)}`)}
              className="group block pit-panel rounded-2xl p-6 relative overflow-hidden hover:border-white/25 transition-colors"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-12 -right-12 w-56 h-56 rounded-full blur-3xl opacity-25 group-hover:opacity-45 transition-opacity"
                style={{ backgroundColor: teamColor }}
              />
              <div className="flex items-start justify-between gap-3 mb-4 relative z-10">
                <div>
                  <span className="pit-kicker text-neutral-400 block mb-1">TEAM</span>
                  <h2 className="text-xl font-black italic font-display tracking-tight text-chalk group-hover:text-red-400 transition-colors">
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

              <div className="relative z-10 py-3">
                <TeamCarImage
                  teamName={profile.team}
                  imgClassName="max-h-24 mx-auto motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:translate-x-1"
                />
              </div>

              <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between text-xs font-medium text-neutral-300 group-hover:text-chalk">
                <span>View team</span>
                <ArrowUpRight size={15} className="text-neutral-400 group-hover:text-chalk transition-colors" aria-hidden="true" />
              </div>
            </Link>

            {/* Compact Standings Leaderboard */}
            <section className="pit-panel rounded-2xl p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-black tracking-tight flex items-center gap-2 text-chalk">
                  <BarChart2 size={16} className="text-neutral-400" aria-hidden="true" />
                  Standings
                </h2>
                <Link to="/drivers" className="text-[11px] font-mono text-neutral-400 hover:text-chalk transition-colors">
                  All drivers →
                </Link>
              </div>

              {topStandings.length > 0 ? (
                <div className="space-y-1">
                  <div className="grid grid-cols-[24px_1fr_auto] gap-2 px-2 pb-1.5 text-[11px] font-mono text-neutral-400 border-b border-white/10">
                    <span>Pos</span>
                    <span>Driver</span>
                    <span className="text-right">Pts</span>
                  </div>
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
                        className={`grid grid-cols-[24px_1fr_auto] items-center gap-2 px-2 py-2 rounded-lg transition-colors ${
                          isActive
                            ? 'bg-white/[0.07] border border-white/15'
                            : 'hover:bg-white/[0.04] border border-transparent'
                        }`}
                      >
                        <span className="text-xs font-mono font-bold text-neutral-400 tabular-nums">
                          {dr.position ?? idx + 1}
                        </span>
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-[3px] h-6 rounded-full shrink-0"
                            style={{ backgroundColor: drColor }}
                            aria-hidden="true"
                          />
                          <DriverPortrait
                            codeOrName={drCode}
                            name={dr.name}
                            teamColor={drColor}
                            variant="avatar"
                            className="w-7 h-7 shrink-0 text-[10px]"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-chalk truncate">
                              {drLast || dr.name}
                            </div>
                            <div className="text-[11px] text-neutral-400 truncate">{dr.team}</div>
                          </div>
                        </div>
                        <span className="text-xs font-mono font-black text-chalk tabular-nums">
                          {formatPoints(dr.points)}
                        </span>
                      </Link>
                    );
                  })}

                  {currentOutsideTop10 && (
                    <>
                      <div className="my-2 border-t border-dashed border-white/15" />
                      <div className="grid grid-cols-[24px_1fr_auto] items-center gap-2 px-2 py-2 rounded-lg bg-white/[0.07] border border-white/15">
                        <span className="text-xs font-mono font-bold text-neutral-300 tabular-nums">
                          {currentOutsideTop10.position ?? profile.position}
                        </span>
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-[3px] h-6 rounded-full shrink-0"
                            style={{ backgroundColor: teamColor }}
                            aria-hidden="true"
                          />
                          <DriverPortrait
                            codeOrName={codeOrName}
                            name={profile.name}
                            teamColor={teamColor}
                            variant="avatar"
                            className="w-7 h-7 shrink-0 text-[10px]"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-chalk truncate">
                              {lastName || profile.name}
                            </div>
                            <div className="text-[11px] text-neutral-400 truncate">{profile.team}</div>
                          </div>
                        </div>
                        <span className="text-xs font-mono font-black text-chalk tabular-nums">
                          {formatPoints(currentOutsideTop10.points ?? profile.points)}
                        </span>
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <p className="text-xs text-neutral-400">Standings unavailable right now.</p>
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
            year={currentYear}
          />
        )}
      </div>
    </div>
  );
};

export default DriverProfilePage;
