import { useState, type ReactNode } from 'react';
import { DriverProfile, TeamProgressionEntry } from '../types/f1';
import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { teamLogos, getTeamColor, getTeamLogoToneClass, getDriverColor } from '../data/teamData';
import { getDriverBio, formatOrdinal } from '../data/driverBio';
import { DriverPortrait, TeamCarImage } from '../components/ui/F1Media';
import { CountryFlag } from '../components/ui/CountryFlag';
import { getCountryCode } from '../data/trackData';
import {
  Trophy,
  Award,
  ArrowLeft,
  AlertTriangle,
  Users,
  TrendingUp,
  Flag,
  ChevronRight,
  PieChart,
  Ban,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
} from 'recharts';
import { fetchTeamProfile } from '../services/api';
import {
  fetchTeamProfileWithFallback,
  type TeamProfileWithFallback,
} from '../utils/seasonFallback';
import IncidentBreakdownModal from '../components/ui/IncidentBreakdownModal';
import { formatPoints } from '../utils/data';
import { incidentBreakdownLabel } from '../utils/incidents';
import { applyNavigationDirection, preloadRouteChunk } from '../utils/routeTransitions';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

interface TeamStatCard {
  label: string;
  value: ReactNode;
  icon: LucideIcon;
  color: string;
  sub?: string;
  onOpen?: () => void;
}

const TeamProfilePage = () => {
  const { id } = useParams();
  const currentYear = new Date().getFullYear();

  const { data, isLoading: loading, error } = useQuery<TeamProfileWithFallback>({
    queryKey: ['teamProfile', currentYear, id],
    queryFn: ({ signal }) =>
      fetchTeamProfileWithFallback(currentYear, id as string, signal, fetchTeamProfile),
    enabled: !!id,
  });

  const profile = data ?? null;
  const activeYear = profile?.year ?? currentYear;
  const isFallbackSeason = Boolean(profile?.isFallbackSeason);
  useDocumentTitle(profile?.name ? `${profile.name} · Constructor Profile` : 'Constructor Profile');

  const [incidentModal, setIncidentModal] = useState<'dnf' | 'dns' | null>(null);

  const teamColor = profile?.name ? getTeamColor(profile.name) : '#e10600';
  const teamLogo = profile?.name ? teamLogos[profile.name] : null;

  if (loading) {
    return (
      <div className="bg-tarmac min-h-screen text-chalk font-sans">
        <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 xl:px-10 py-6 md:py-8 xl:py-10">
          <div className="motion-safe:animate-pulse space-y-6 w-full" role="status" aria-label="Loading constructor profile">
            <span className="sr-only">Loading constructor profile...</span>
            <div className="h-64 md:h-80 pit-panel rounded-xs w-full" />
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-px bg-white/10 border border-white/10 rounded-xs overflow-hidden">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="h-24 bg-[#0b0d10]" />
              ))}
            </div>
            <div className="h-96 pit-panel rounded-xs w-full" />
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
            <h1 className="text-2xl sm:text-3xl font-black uppercase italic mb-2">Team Not Found</h1>
            <p className="text-neutral-400 text-sm mb-6">{error?.message || 'Could not load data for this team.'}</p>
            <Link
              to="/teams"
              className="inline-flex min-h-11 sm:min-h-0 sm:h-9 items-center gap-2 px-5 bg-red-600 hover:bg-red-500 text-white rounded-xs font-mono font-black text-xs uppercase tracking-wider transition-colors"
            >
              <ArrowLeft size={14} aria-hidden="true" /> Back to Teams
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const dnfDetails = profile.dnf_details ?? [];
  const dnsDetails = profile.dns_details ?? [];
  const dnfTotal = Number(profile.dnfs) || 0;
  const dnsTotal = Number(profile.dnss) || 0;
  const stats: TeamStatCard[] = [
    {
      label: 'Championship Rank',
      value: formatOrdinal(profile.position),
      icon: Trophy,
      color: profile.position === 1 ? 'text-amber-300' : 'text-chalk',
    },
    { label: 'Total Points', value: formatPoints(profile.points), icon: PieChart, color: 'text-chalk' },
    { label: 'Race Wins', value: profile.wins ?? 0, icon: Flag, color: 'text-amber-400' },
    { label: 'Podium Finishes', value: profile.podiums ?? 0, icon: Award, color: 'text-neutral-200' },
    {
      label: 'DNFs',
      value: dnfTotal,
      icon: AlertTriangle,
      color: 'text-red-400',
      sub: incidentBreakdownLabel(Number(profile.race_dnfs) || 0, Number(profile.sprint_dnfs) || 0),
      onOpen: dnfTotal > 0 ? () => setIncidentModal('dnf') : undefined,
    },
    {
      label: 'DNSs',
      value: dnsTotal,
      icon: Ban,
      color: 'text-orange-400',
      sub: incidentBreakdownLabel(Number(profile.race_dnss) || 0, Number(profile.sprint_dnss) || 0),
      onOpen: dnsTotal > 0 ? () => setIncidentModal('dns') : undefined,
    },
  ];

  return (
    <div className="bg-tarmac min-h-screen text-chalk font-sans">
      <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 xl:px-10 py-6 md:py-8 xl:py-10 space-y-6">
        {/* Breadcrumb */}
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-xs font-mono text-neutral-400">
          <Link to="/" className="hover:text-chalk transition-colors">
            Home
          </Link>
          <span aria-hidden="true">›</span>
          <Link
            to="/teams"
            viewTransition
            onMouseEnter={() => preloadRouteChunk('/teams')}
            onClick={() => applyNavigationDirection(`/team/${id}`, '/teams')}
            className="hover:text-chalk transition-colors"
          >
            Teams
          </Link>
          <span aria-hidden="true">›</span>
          <span className="text-chalk font-bold">{profile.name}</span>
          {isFallbackSeason && (
            <span className="ml-1 px-2 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider rounded-xs bg-amber-500/15 border border-amber-400/35 text-amber-300">
              {currentYear} Pre-Season · {activeYear} Final
            </span>
          )}
        </nav>

        {/* Split Hero with Car Showcase */}
        <section
          className="pit-panel rounded-xs border-l-2 p-4 sm:p-6 md:p-8 relative overflow-hidden"
          style={{ borderLeftColor: teamColor }}
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-center">
            <div className="lg:col-span-6 space-y-4">
              <div className="flex items-center gap-4">
                {teamLogo && (
                  <img
                    src={teamLogo}
                    alt={profile.name}
                    width={60}
                    height={48}
                    className={`h-11 w-auto object-contain ${getTeamLogoToneClass(profile.name)}`}
                  />
                )}
                <div className="h-6 w-px bg-white/15" aria-hidden="true" />
                <span className="pit-kicker text-neutral-400">Constructor · {activeYear}</span>
              </div>

              <h1 className="text-3xl min-[400px]:text-4xl sm:text-6xl font-black italic font-display tracking-tight text-chalk pr-2 wrap-break-word">
                {profile.name}
              </h1>

              <div className="flex flex-wrap items-center gap-2.5">
                <span
                  className="inline-flex h-8 items-center px-3 rounded-xs text-xs font-mono font-black border tabular-nums"
                  style={{
                    borderColor: `${teamColor}66`,
                    color: teamColor,
                    backgroundColor: `${teamColor}1A`,
                  }}
                >
                  P{profile.position ?? '-'} · {formatPoints(profile.points)} Points
                </span>
                <span className="inline-flex h-8 items-center px-3 bg-[#08090b] text-neutral-300 text-xs font-mono font-bold rounded-xs border border-white/15">
                  {activeYear} FIA F1 World Championship
                </span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="py-5 px-4 rounded-xs bg-[#08090b] border border-white/10">
                <TeamCarImage teamName={profile.name} imgClassName="max-h-40 sm:max-h-48 mx-auto" />
              </div>
            </div>
          </div>
        </section>

        {/* Key Stats Strip */}
        <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-px bg-white/10 border border-white/10 rounded-xs overflow-hidden">
          {stats.map((stat, i) => {
            const cellClass = `group relative bg-[#0b0d10] px-3.5 sm:px-4 py-3.5 w-full text-left transition-colors ${
              stat.onOpen ? 'hover:bg-[#13161b] cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-red-500' : ''
            }`;
            const cellBody = (
              <>
                {stat.onOpen && (
                  <span className="absolute top-3 right-3 text-[10px] font-mono uppercase tracking-wider text-neutral-400 group-hover:text-chalk transition-colors">
                    Details →
                  </span>
                )}
                <div className="flex items-center gap-1.5 mb-2">
                  <stat.icon size={14} className="text-neutral-400 shrink-0" aria-hidden="true" />
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-neutral-400">
                    {stat.label}
                  </span>
                </div>
                <div className={`text-2xl sm:text-3xl font-black font-mono tracking-tight tabular-nums ${stat.color}`}>
                  {stat.value}
                </div>
                {stat.sub && (
                  <span className="mt-1 block text-[11px] font-mono font-bold uppercase tracking-wider text-neutral-400">
                    {stat.sub}
                  </span>
                )}
              </>
            );
            return stat.onOpen ? (
              <button key={i} type="button" onClick={stat.onOpen} className={cellClass}>
                {cellBody}
              </button>
            ) : (
              <div key={i} className={cellClass}>
                {cellBody}
              </div>
            );
          })}
        </section>

        {/* Driver Lineup & Points Contribution with Headshot Cutouts */}
        {profile.drivers && profile.drivers.length > 0 && (
          <section className="pit-panel rounded-xs p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
              <h2 className="text-lg sm:text-xl font-black tracking-tight flex items-center gap-2.5 text-chalk">
                <Users className="text-red-500 shrink-0" size={20} aria-hidden="true" />
                Driver Lineup &amp; Points Contribution
              </h2>
              <span className="text-xs text-neutral-400 font-mono">
                {profile.drivers.length} Drivers Active
              </span>
            </div>

            {profile.drivers.length === 2 && (
              <div className="mb-5">
                <div className="flex flex-wrap justify-between items-center gap-x-3 gap-y-1 text-xs font-mono text-neutral-300 mb-2 tabular-nums">
                  <span>
                    {profile.drivers[0].name} ({profile.drivers[0].points_share}%)
                  </span>
                  <span>
                    {profile.drivers[1].name} ({profile.drivers[1].points_share}%)
                  </span>
                </div>
                <div className="w-full bg-[#13161b] rounded-none h-2 overflow-hidden flex">
                  <div
                    className="h-full transition-ui duration-500"
                    style={{ width: `${profile.drivers[0].points_share}%`, backgroundColor: teamColor }}
                  />
                  <div
                    className="h-full bg-neutral-600 transition-ui duration-500"
                    style={{ width: `${profile.drivers[1].points_share}%` }}
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
              {profile.drivers.map((dr: DriverProfile, idx) => {
                const codeOrName = dr.abbreviation || dr.code || dr.name;
                const drColor = getDriverColor(codeOrName, profile.name);
                const bio = getDriverBio(codeOrName) ?? getDriverBio(dr.name);
                const drSlug = dr.driverId || dr.id || dr.name?.toLowerCase().replace(/\s+/g, '_') || `dr_${idx}`;
                const racingNum =
                  (dr.driver_number && dr.driver_number > 0 ? dr.driver_number : undefined) ??
                  (dr.number > 0 ? dr.number : undefined) ??
                  bio?.number ??
                  0;
                return (
                  <Link
                    key={drSlug}
                    to={`/driver/${encodeURIComponent(drSlug)}`}
                    viewTransition
                    onMouseEnter={() => preloadRouteChunk(`/driver/${encodeURIComponent(drSlug)}`)}
                    className="group relative bg-[#08090b] hover:bg-[#13161b] border border-white/10 hover:border-white/25 border-l-2 rounded-xs px-3.5 sm:px-5 pt-4 pb-0 transition-colors flex items-stretch justify-between gap-3 sm:gap-4 overflow-hidden h-full"
                    style={{ borderLeftColor: drColor }}
                  >
                    <div className="pb-4 flex flex-col justify-between min-w-0 flex-1 relative z-10">
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          {bio && (
                            <CountryFlag
                              code={bio.countryCode}
                              className="w-4 h-3 rounded-[2px] object-cover shrink-0 ring-1 ring-white/15"
                            />
                          )}
                          {racingNum > 0 && (
                            <span className="font-mono text-[11px] font-black px-1.5 py-0.5 rounded-xs bg-[#0b0d10] text-neutral-300 border border-white/10 tabular-nums">
                              #{racingNum}
                            </span>
                          )}
                          {dr.abbreviation && (
                            <span className="text-xs font-mono font-bold text-neutral-400">
                              {dr.abbreviation}
                            </span>
                          )}
                        </div>
                        <h3 className="font-black italic uppercase font-display text-chalk text-lg sm:text-xl leading-tight group-hover:text-red-400 transition-colors pr-2">
                          {dr.name}
                        </h3>
                      </div>

                      <div className="mt-3 pt-2.5 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-x-4 gap-y-1 font-mono text-xs tabular-nums">
                        <div className="flex items-center gap-2.5 text-neutral-400">
                          <span>
                            Rank: <strong className="text-chalk">P{dr.position}</strong>
                          </span>
                          <span>·</span>
                          <span>
                            Share: <strong className="text-chalk">{dr.points_share}%</strong>
                          </span>
                        </div>
                        <span className="inline-flex items-center gap-1 font-black text-base text-chalk">
                          {formatPoints(dr.points)} <span className="text-[10px] font-bold text-neutral-400">PTS</span>
                          <ChevronRight size={14} className="text-neutral-500 group-hover:text-chalk transition-colors" aria-hidden="true" />
                        </span>
                      </div>
                    </div>

                    <div className="w-20 h-20 min-[400px]:w-24 min-[400px]:h-24 sm:w-28 sm:h-28 shrink-0 self-end flex items-end justify-end">
                      <DriverPortrait
                        codeOrName={codeOrName}
                        name={dr.name}
                        teamColor={drColor}
                        variant="cutout"
                        pose="headshot"
                        className="w-full h-full"
                        imgClassName="w-full h-full object-contain object-bottom"
                      />
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {/* Team Points Progression Chart */}
        <section className="pit-panel rounded-xs p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
            <h2 className="text-lg sm:text-xl font-black tracking-tight flex items-center gap-2.5 text-chalk">
              <TrendingUp className="text-amber-400 shrink-0" size={20} aria-hidden="true" />
              Constructors Points Progression
            </h2>
            <span className="text-xs text-neutral-400 font-mono">Cumulative PTS by Round</span>
          </div>

          <div className="h-[280px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={profile.progression} margin={{ top: 10, right: 20, left: 0, bottom: 10 }}>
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
                    return row ? `${row.race_name} (+${row.points} pts)` : loc;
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

        {/* Round by Round Results Table */}
        <section className="pit-panel rounded-xs overflow-hidden">
          <div className="px-4 sm:px-5 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg sm:text-xl font-black tracking-tight flex items-center gap-2 text-chalk">
              <Flag size={18} className="text-red-500 shrink-0" aria-hidden="true" />
              Round-by-Round Team Performance
            </h2>
            <span className="text-xs text-neutral-400 font-mono tabular-nums">
              {profile.progression?.length || 0} Races Scored
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#08090b] text-neutral-400 text-[11px] font-mono font-black uppercase tracking-wider text-left border-b border-white/10 whitespace-nowrap">
                <tr>
                  <th className="py-3 px-3 sm:px-4 w-14 sm:w-16 text-center">Rnd</th>
                  <th className="py-3 px-3 sm:px-4">Grand Prix</th>
                  <th className="py-3 px-3 sm:px-4 text-right">Points Scored</th>
                  <th className="py-3 px-3 sm:px-4 text-right">Cumulative Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.07]">
                {profile.progression &&
                  profile.progression.map((row: TeamProgressionEntry) => {
                    const gpFlagCode = getCountryCode({
                      location: row.location,
                      name: row.race_name,
                    });
                    return (
                      <tr key={row.round} className="hover:bg-[#13161b] transition-colors">
                        <td className="py-2.5 px-3 sm:px-4 text-center font-mono font-bold text-neutral-400 tabular-nums whitespace-nowrap">
                          {row.round}
                        </td>
                        <td className="py-2.5 px-3 sm:px-4 font-bold text-chalk whitespace-nowrap">
                          <Link
                            to={`/race/${activeYear}/${row.round}`}
                            className="inline-flex items-center gap-2.5 hover:text-red-400 transition-colors"
                          >
                            {gpFlagCode && (
                              <CountryFlag
                                code={gpFlagCode}
                                className="w-4 h-3 rounded-[2px] object-cover shrink-0 ring-1 ring-white/15"
                              />
                            )}
                            <span>{row.race_name}</span>
                          </Link>
                          <div className="text-xs text-neutral-400 font-normal mt-0.5">{row.location}</div>
                        </td>
                        <td className="py-2.5 px-3 sm:px-4 text-right font-mono font-bold text-chalk tabular-nums whitespace-nowrap">
                          {row.points > 0 ? `+${formatPoints(row.points)}` : '0'}
                        </td>
                        <td className="py-2.5 px-3 sm:px-4 text-right font-mono font-bold text-neutral-300 tabular-nums whitespace-nowrap">
                          {formatPoints(row.cumulative_points)}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </section>

        {incidentModal && (
          <IncidentBreakdownModal
            kind={incidentModal}
            incidents={incidentModal === 'dnf' ? dnfDetails : dnsDetails}
            onClose={() => setIncidentModal(null)}
            year={activeYear}
            showDriver
          />
        )}
      </div>
    </div>
  );
};

export default TeamProfilePage;
