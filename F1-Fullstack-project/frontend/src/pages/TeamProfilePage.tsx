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
import type { TeamProfilePayload } from '../services/api';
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
  hoverClass?: string;
}

const TeamProfilePage = () => {
  const { id } = useParams();
  const currentYear = new Date().getFullYear();

  const { data, isLoading: loading, error } = useQuery<TeamProfilePayload>({
    queryKey: ['teamProfile', currentYear, id],
    queryFn: ({ signal }) => fetchTeamProfile(currentYear, id as string, signal),
    enabled: !!id,
  });

  const profile = data ?? null;
  useDocumentTitle(profile?.name ? `${profile.name} · Constructor Profile` : 'Constructor Profile');

  const [incidentModal, setIncidentModal] = useState<'dnf' | 'dns' | null>(null);

  const teamColor = profile?.name ? getTeamColor(profile.name) : '#e10600';
  const teamLogo = profile?.name ? teamLogos[profile.name] : null;

  if (loading) {
    return (
      <div className="bg-tarmac min-h-screen text-chalk font-sans">
        <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 xl:px-10 py-6 md:py-8 xl:py-10">
          <div className="motion-safe:animate-pulse space-y-8 w-full" role="status" aria-label="Loading constructor profile">
            <div className="h-64 md:h-80 bg-neutral-900/70 border border-white/10 rounded-2xl w-full" />
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="h-28 bg-neutral-900/70 border border-white/10 rounded-xl" />
              ))}
            </div>
            <div className="h-96 bg-neutral-900/70 border border-white/10 rounded-2xl w-full" />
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
          <h1 className="text-3xl font-black mb-2">Team Not Found</h1>
          <p className="text-neutral-400 mb-6">{error?.message || 'Could not load data for this team.'}</p>
          <Link
            to="/teams"
            className="inline-flex items-center gap-2 px-6 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-full font-bold text-sm transition-colors"
          >
            <ArrowLeft size={16} aria-hidden="true" /> Back to Teams
          </Link>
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
      hoverClass: 'hover:border-red-500/50',
    },
    {
      label: 'DNSs',
      value: dnsTotal,
      icon: Ban,
      color: 'text-orange-400',
      sub: incidentBreakdownLabel(Number(profile.race_dnss) || 0, Number(profile.sprint_dnss) || 0),
      onOpen: dnsTotal > 0 ? () => setIncidentModal('dns') : undefined,
      hoverClass: 'hover:border-orange-500/50',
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
        </nav>

        {/* Split Hero with 2026 Car Showcase */}
        <section className="pit-panel rounded-2xl p-6 sm:p-8 md:p-10 relative overflow-hidden">
          <div className="h-0.5 w-full bg-red-600 absolute top-0 left-0 right-0 z-20" aria-hidden="true" />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-12 w-[500px] h-[500px] rounded-full blur-[120px] opacity-25"
            style={{ backgroundColor: teamColor }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-6 -bottom-10 text-[8rem] md:text-[14rem] font-black text-white/[0.025] leading-none select-none italic -skew-x-12 whitespace-nowrap"
          >
            {profile.name?.substring(0, 3).toUpperCase()}
          </div>

          <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-6 space-y-5">
              <div className="flex items-center gap-4">
                {teamLogo && (
                  <img
                    src={teamLogo}
                    alt={profile.name}
                    width={60}
                    height={48}
                    className={`h-11 w-auto object-contain drop-shadow-xl ${getTeamLogoToneClass(profile.name)}`}
                  />
                )}
                <div className="h-6 w-px bg-white/15" aria-hidden="true" />
                <span className="pit-kicker text-neutral-400">Constructor · {currentYear}</span>
              </div>

              <h1 className="text-4xl sm:text-6xl font-black italic font-display tracking-tight text-chalk">
                {profile.name}
              </h1>

              <div className="flex flex-wrap items-center gap-3">
                <span
                  className="px-4 py-1.5 rounded-full text-xs font-mono font-black border tabular-nums"
                  style={{
                    borderColor: `${teamColor}66`,
                    color: teamColor,
                    backgroundColor: `${teamColor}1A`,
                  }}
                >
                  P{profile.position ?? '-'} · {formatPoints(profile.points)} Points
                </span>
                <span className="px-4 py-1.5 bg-[#0b0d10] text-neutral-300 text-xs font-mono font-bold rounded-full border border-white/10">
                  {currentYear} FIA F1 World Championship
                </span>
              </div>
            </div>

            <div className="lg:col-span-6 relative">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-2xl opacity-45"
                style={{
                  backgroundImage: `radial-gradient(circle at 50% 55%, ${teamColor}38, transparent 70%)`,
                }}
              />
              <div className="relative z-10 py-4 px-3 rounded-2xl bg-[#0b0d10]/70 border border-white/10">
                <TeamCarImage teamName={profile.name} imgClassName="max-h-40 sm:max-h-48 mx-auto" />
              </div>
            </div>
          </div>
        </section>

        {/* Key Stats Grid */}
        <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
          {stats.map((stat, i) => {
            const cardClass = `group relative pit-panel rounded-2xl p-5 overflow-hidden w-full text-left transition-colors hover:border-white/25 ${
              stat.onOpen ? `cursor-pointer ${stat.hoverClass ?? ''}` : ''
            }`;
            const cardBody = (
              <>
                <div className="absolute -right-3 -top-3 opacity-5 group-hover:opacity-10 transition-opacity" aria-hidden="true">
                  <stat.icon size={72} />
                </div>
                {stat.onOpen && (
                  <span className="absolute top-3.5 right-3.5 text-[10px] font-mono uppercase tracking-wider text-neutral-400 group-hover:text-chalk transition-colors">
                    Details →
                  </span>
                )}
                <div className="flex items-center gap-2 mb-2.5">
                  <stat.icon size={15} className="text-neutral-400" aria-hidden="true" />
                  <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                    {stat.label}
                  </span>
                </div>
                <div className={`text-3xl font-black font-mono tracking-tight tabular-nums ${stat.color}`}>
                  {stat.value}
                </div>
                {stat.sub && (
                  <span className="mt-1.5 block text-[11px] font-mono font-bold uppercase tracking-wider text-neutral-400">
                    {stat.sub}
                  </span>
                )}
              </>
            );
            return stat.onOpen ? (
              <button key={i} type="button" onClick={stat.onOpen} className={cardClass}>
                {cardBody}
              </button>
            ) : (
              <div key={i} className={cardClass}>
                {cardBody}
              </div>
            );
          })}
        </section>

        {/* Driver Lineup & Points Contribution with Cutout Portraits */}
        {profile.drivers && profile.drivers.length > 0 && (
          <section className="pit-panel rounded-2xl p-6 md:p-8">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl md:text-2xl font-black tracking-tight flex items-center gap-3 text-chalk">
                <Users className="text-red-500" size={22} aria-hidden="true" />
                Driver Lineup &amp; Points Contribution
              </h2>
              <span className="text-xs text-neutral-400 font-mono">
                {profile.drivers.length} Drivers Active
              </span>
            </div>

            {profile.drivers.length === 2 && (
              <div className="mb-6">
                <div className="flex justify-between items-center text-xs font-mono text-neutral-300 mb-2 tabular-nums">
                  <span>
                    {profile.drivers[0].name} ({profile.drivers[0].points_share}%)
                  </span>
                  <span>
                    {profile.drivers[1].name} ({profile.drivers[1].points_share}%)
                  </span>
                </div>
                <div className="w-full bg-neutral-800 rounded-full h-2.5 overflow-hidden flex">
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

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
                    className="group relative bg-[#0b0d10]/85 hover:bg-neutral-900 border border-white/10 hover:border-white/25 rounded-xl p-4 sm:p-5 transition-ui flex items-center justify-between gap-4 overflow-hidden"
                  >
                    {racingNum > 0 && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none select-none absolute right-14 top-1 text-5xl font-black italic text-white/[0.06] tabular-nums"
                      >
                        {racingNum}
                      </span>
                    )}
                    <div className="flex items-center gap-4 min-w-0 relative z-10">
                      <div
                        className="relative w-16 h-20 rounded-xl border border-white/10 bg-tarmac overflow-hidden shrink-0 flex items-end justify-center"
                        style={{
                          backgroundImage: `radial-gradient(circle at 50% 40%, ${drColor}33, transparent 75%)`,
                        }}
                      >
                        <DriverPortrait
                          codeOrName={codeOrName}
                          name={dr.name}
                          teamColor={drColor}
                          variant="cutout"
                          pose={idx % 2 === 0 ? 'right' : 'left'}
                          className="w-full h-full"
                          imgClassName="w-full h-full object-contain object-top motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-105"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          {bio && (
                            <CountryFlag
                              code={bio.countryCode}
                              className="w-4 h-3 rounded-[2px] object-cover shrink-0 ring-1 ring-white/15"
                            />
                          )}
                          <h3 className="font-black text-chalk text-lg group-hover:text-red-400 transition-colors truncate">
                            {dr.name}
                          </h3>
                          {dr.abbreviation && (
                            <span className="text-xs font-mono font-bold text-neutral-400">
                              ({dr.abbreviation})
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-neutral-400 mt-1 flex items-center gap-3 font-mono tabular-nums">
                          <span>
                            Rank: <strong className="text-chalk">P{dr.position}</strong>
                          </span>
                          <span>•</span>
                          <span>
                            Share: <strong className="text-chalk">{dr.points_share}%</strong>
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0 relative z-10">
                      <div className="text-right">
                        <div className="text-2xl font-black font-mono text-chalk tabular-nums">
                          {formatPoints(dr.points)}
                        </div>
                        <span className="text-[11px] text-neutral-400 uppercase font-bold">PTS</span>
                      </div>
                      <ChevronRight
                        size={18}
                        className="text-neutral-500 group-hover:text-chalk transition-colors"
                        aria-hidden="true"
                      />
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {/* Team Points Progression Chart */}
        <section className="pit-panel rounded-2xl p-6 md:p-8">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl md:text-2xl font-black tracking-tight flex items-center gap-3 text-chalk">
              <TrendingUp className="text-amber-400" size={22} aria-hidden="true" />
              Constructors Points Progression
            </h2>
            <span className="text-xs text-neutral-400 font-mono">Cumulative PTS by Round</span>
          </div>

          <div className="h-[320px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={profile.progression} margin={{ top: 10, right: 20, left: 0, bottom: 10 }}>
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
                    return row ? `${row.race_name} (+${row.points} pts)` : loc;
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

        {/* Round by Round Results Table */}
        <section className="pit-panel rounded-2xl overflow-hidden">
          <div className="p-6 border-b border-white/10 flex items-center justify-between">
            <h2 className="text-xl font-black tracking-tight flex items-center gap-2 text-chalk">
              <Flag size={20} className="text-red-500" aria-hidden="true" />
              Round-by-Round Team Performance
            </h2>
            <span className="text-xs text-neutral-400 font-mono tabular-nums">
              {profile.progression?.length || 0} Races Scored
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#0b0d10] text-neutral-400 text-xs uppercase font-semibold text-left border-b border-white/10">
                <tr>
                  <th className="p-4 w-16 text-center">Rnd</th>
                  <th className="p-4">Grand Prix</th>
                  <th className="p-4 text-right">Points Scored</th>
                  <th className="p-4 text-right">Cumulative Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {profile.progression &&
                  profile.progression.map((row: TeamProgressionEntry) => {
                    const gpFlagCode = getCountryCode({
                      location: row.location,
                      name: row.race_name,
                    });
                    return (
                      <tr key={row.round} className="hover:bg-white/[0.03] transition-colors">
                        <td className="p-4 text-center font-mono font-bold text-neutral-400 tabular-nums">
                          {row.round}
                        </td>
                        <td className="p-4 font-bold text-chalk">
                          <Link
                            to={`/race/${currentYear}/${row.round}`}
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
                        <td className="p-4 text-right font-mono font-bold text-chalk tabular-nums">
                          {row.points > 0 ? `+${formatPoints(row.points)}` : '0'}
                        </td>
                        <td className="p-4 text-right font-mono font-bold text-neutral-300 tabular-nums">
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
            year={currentYear}
            showDriver
          />
        )}
      </div>
    </div>
  );
};

export default TeamProfilePage;
