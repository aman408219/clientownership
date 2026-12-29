import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  ChevronRight,
  FileSearch,
  IndianRupee,
  Scale,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { api } from '../api';
import type { DashboardData, PublicUser } from '../types';
import type { NavKey } from './AppShell';
import {
  AnimatedValue,
  formatCurrencyINR,
  formatDate,
  HorizontalDistribution,
  StatusText,
  TrendBarChart,
} from './SharedUI';

interface DashboardViewProps {
  user: PublicUser;
  onNavigate: (key: NavKey) => void;
  onOpenClient: (clientId: string) => void;
  refreshSignal: number;
}

export function DashboardView({
  user,
  onNavigate,
  onOpenClient,
  refreshSignal,
}: DashboardViewProps) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .dashboard()
      .then((res) => {
        if (active) {
          setData(res);
          setError('');
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshSignal]);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white" />
          ))}
        </div>
        <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 px-5 py-4 text-sm text-[#B91C1C]">
        {error || 'Dashboard data unavailable.'}
      </div>
    );
  }

  const isAdmin = user.role === 'admin';
  const s = data.stats;
  const activeRatio = s.totalClients > 0 ? Math.round((s.activeClients / s.totalClients) * 100) : 0;

  const kpis: Array<{
    label: string;
    value: number;
    currency?: boolean;
    meta: string;
    target: NavKey;
    progress?: number;
    accent: string;
    topBorder: string;
    iconBg: string;
    iconColor: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = isAdmin
    ? [
        {
          label: 'Total Registered Clients',
          value: s.totalClients,
          meta: `${s.activeClients} active · ${s.expiredClients} expired`,
          target: 'clients',
          progress: activeRatio,
          accent: '#0F5C4D',
          topBorder: 'border-t-[#0F5C4D]',
          iconBg: 'bg-[#E9F2EF]',
          iconColor: 'text-[#0F5C4D]',
          icon: Users,
        },
        {
          label: 'Open Disputes',
          value: s.openDisputes,
          meta: `${s.activeDuplicateAttempts} active duplicate attempts`,
          target: 'disputes',
          progress: s.openDisputes > 0 ? Math.min(100, s.openDisputes * 25) : 0,
          accent: '#DC2626',
          topBorder: 'border-t-[#DC2626]',
          iconBg: 'bg-red-50',
          iconColor: 'text-[#B91C1C]',
          icon: Scale,
        },
        {
          label: 'Pending Reviews',
          value: s.pendingKyc + s.pendingRenewals,
          meta: `${s.pendingKyc} KYC · ${s.pendingRenewals} renewals`,
          target: s.pendingKyc > 0 ? 'kyc' : 'expiry',
          progress:
            s.totalBrokersAgents > 0
              ? Math.min(100, Math.round(((s.pendingKyc + s.pendingRenewals) / Math.max(1, s.totalBrokersAgents)) * 100))
              : 0,
          accent: '#1E3A5F',
          topBorder: 'border-t-[#1E3A5F]',
          iconBg: 'bg-[#EBF0F6]',
          iconColor: 'text-[#1E3A5F]',
          icon: ShieldCheck,
        },
        {
          label: 'Total Booking Value',
          value: s.totalBookingValue,
          currency: true,
          meta: `${s.totalBrokersAgents} agents & brokers`,
          target: 'pipeline',
          progress: s.totalBookingValue > 0 ? 100 : 0,
          accent: '#15803D',
          topBorder: 'border-t-[#15803D]',
          iconBg: 'bg-[#EAF5EE]',
          iconColor: 'text-[#15803D]',
          icon: IndianRupee,
        },
      ]
    : [
        {
          label: 'My Registrations',
          value: s.totalClients,
          meta: `${s.activeClients} active · ${s.expiringSoonClients} expiring soon`,
          target: 'clients',
          progress: activeRatio,
          accent: '#0F5C4D',
          topBorder: 'border-t-[#0F5C4D]',
          iconBg: 'bg-[#E9F2EF]',
          iconColor: 'text-[#0F5C4D]',
          icon: Users,
        },
        {
          label: 'Searches Today',
          value: s.searchesToday,
          meta: 'Phone checks logged',
          target: 'check',
          progress: Math.min(100, s.searchesToday * 15),
          accent: '#1E3A5F',
          topBorder: 'border-t-[#1E3A5F]',
          iconBg: 'bg-[#EBF0F6]',
          iconColor: 'text-[#1E3A5F]',
          icon: FileSearch,
        },
        {
          label: 'Follow-ups Due',
          value: s.followUpsDue,
          meta: 'Due today or overdue',
          target: 'clients',
          progress: s.totalClients > 0 ? Math.min(100, Math.round((s.followUpsDue / s.totalClients) * 100)) : 0,
          accent: '#0284C7',
          topBorder: 'border-t-[#0284C7]',
          iconBg: 'bg-sky-50',
          iconColor: 'text-[#0369A1]',
          icon: CalendarClock,
        },
        {
          label: 'Open Disputes',
          value: s.openDisputes,
          meta: `${s.pendingRenewals} pending renewals`,
          target: 'disputes',
          progress: s.openDisputes > 0 ? Math.min(100, s.openDisputes * 30) : 0,
          accent: '#9F1239',
          topBorder: 'border-t-[#9F1239]',
          iconBg: 'bg-rose-50',
          iconColor: 'text-[#9F1239]',
          icon: Scale,
        },
      ];

  const trendSum = data.trend14Days.reduce((acc, d) => acc + d.count, 0);

  return (
    <div className="space-y-8">
      {/* Header & quick actions */}
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold tracking-wider text-[#0F766E] uppercase">
            {isAdmin ? 'Dashboard' : 'Personal Workspace'}
          </p>
          <h2 className="mt-1 font-display text-2xl font-semibold text-slate-900">
            Welcome back, {user.name}
          </h2>
          {!isAdmin && data.mostRecentRegistration && (
            <p className="mt-1 text-sm text-slate-500">
              Latest registration:{' '}
              <button
                type="button"
                onClick={() => onOpenClient(data.mostRecentRegistration!.id)}
                className="font-medium text-slate-900 transition-colors hover:text-[#0F766E] hover:underline"
              >
                {data.mostRecentRegistration.recordNumber} · {data.mostRecentRegistration.name}
              </button>{' '}
              on {formatDate(data.mostRecentRegistration.createdAt)}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('check')}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 transition-all duration-150 hover:-translate-y-px hover:border-slate-400 hover:bg-slate-50 hover:shadow-sm whitespace-nowrap"
          >
            <FileSearch className="h-4 w-4" />
            Check Client
          </button>
          {isAdmin ? (
            <button
              type="button"
              onClick={() => onNavigate('disputes')}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0F766E] px-3.5 py-2 text-sm font-medium text-white transition-all duration-150 hover:-translate-y-px hover:bg-[#115E59] hover:shadow-sm whitespace-nowrap"
            >
              <Scale className="h-4 w-4" />
              Review Disputes
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('register')}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0F766E] px-3.5 py-2 text-sm font-medium text-white transition-all duration-150 hover:-translate-y-px hover:bg-[#115E59] hover:shadow-sm whitespace-nowrap"
            >
              <UserPlus className="h-4 w-4" />
              Register Client
            </button>
          )}
        </div>
      </div>

      {/* Interactive KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <button
              key={kpi.label}
              type="button"
              onClick={() => onNavigate(kpi.target)}
              className={`group rounded-xl border border-slate-200/90 border-t-[3px] ${kpi.topBorder} bg-white p-5 text-left shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className={`flex h-9 w-9 items-center justify-center rounded-lg ${kpi.iconBg} ${kpi.iconColor}`}>
                  <Icon className="h-4.5 w-4.5" />
                </div>
                <ChevronRight className="h-4 w-4 text-slate-300 transition-all duration-200 group-hover:translate-x-0.5 group-hover:text-slate-600" />
              </div>
              <p className="mt-3.5 text-xs font-medium text-slate-500 transition-colors group-hover:text-slate-700">
                {kpi.label}
              </p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
                <AnimatedValue value={kpi.value} currency={kpi.currency} />
              </p>
              <p className="mt-1.5 text-xs text-slate-500">{kpi.meta}</p>
              <div className="mt-3.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full transition-all duration-500 ease-out"
                  style={{
                    width: `${kpi.progress ?? 0}%`,
                    backgroundColor: kpi.accent,
                  }}
                />
              </div>
            </button>
          );
        })}
      </div>

      {/* Interactive Charts Row */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-6 transition-shadow duration-200 hover:shadow-sm lg:col-span-8">
          <div className="mb-3">
            <h3 className="text-base font-semibold text-slate-900">
              14-Day Registration Trend
            </h3>
            <p className="text-xs text-slate-500">
              Hover bars for daily counts ·{' '}
              <span className="font-mono font-medium text-slate-700">{trendSum}</span> total in
              period
            </p>
          </div>
          <TrendBarChart data={data.trend14Days} mode="bar" />
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 transition-shadow duration-200 hover:shadow-sm lg:col-span-4">
          <h3 className="text-base font-semibold text-slate-900">Pipeline Distribution</h3>
          <p className="mb-4 text-xs text-slate-500">
            Hover stages for share · Click to inspect
          </p>
          <HorizontalDistribution
            onItemClick={() => onNavigate(isAdmin ? 'pipeline' : 'clients')}
            items={data.pipelineCounts.map((p) => ({
              label: p.stage,
              count: p.count,
              secondary: p.bookingValue > 0 ? formatCurrencyINR(p.bookingValue) : undefined,
              color:
                p.stage === 'Sold' || p.stage === 'Booked'
                  ? '#15803D'
                  : p.stage === 'Offer'
                  ? '#0F766E'
                  : '#334155',
            }))}
          />
        </div>
      </div>

      {/* Recent Clients & Follow-ups */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white transition-shadow duration-200 hover:shadow-sm lg:col-span-8">
          <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
            <h3 className="text-base font-semibold text-slate-900">
              {isAdmin ? 'Recent Registry Entries' : 'Recent Personal Registrations'}
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('clients')}
              className="group inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] hover:underline"
            >
              View all{' '}
              <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
            </button>
          </div>
          {data.recentClients.length === 0 ? (
            <p className="px-6 py-10 text-center text-sm text-slate-500">
              No registered clients yet.
            </p>
          ) : (
            <div className="max-h-[380px] overflow-auto overscroll-x-contain">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-medium text-slate-500 shadow-[inset_0_-1px_0_#f1f5f9]">
                  <tr>
                    <th className="px-6 py-3">Record</th>
                    <th className="px-4 py-3">Client</th>
                    {isAdmin && <th className="px-4 py-3">Owner</th>}
                    <th className="px-4 py-3">Stage</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-6 py-3 text-right">Expiry</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.recentClients.map((c) => (
                    <tr
                      key={c.id}
                      onClick={() => onOpenClient(c.id)}
                      className="group cursor-pointer transition-colors duration-150 hover:bg-teal-50/35"
                    >
                      <td className="px-6 py-3 font-mono text-xs tabular-nums text-slate-600 transition-colors group-hover:text-[#0F766E]">
                        {c.recordNumber}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{c.name}</p>
                        <p className="font-mono text-xs text-slate-500">
                          {c.normalizedPhone} · {c.city}
                        </p>
                      </td>
                      {isAdmin && (
                        <td className="px-4 py-3 text-xs text-slate-700">
                          <span className="font-medium">{c.ownerName}</span>
                          <span className="block text-slate-400">{c.source}</span>
                        </td>
                      )}
                      <td className="px-4 py-3 text-xs text-slate-700">{c.pipelineStage}</td>
                      <td className="px-4 py-3">
                        <StatusText value={c.status} />
                      </td>
                      <td className="px-6 py-3 text-right font-mono text-xs tabular-nums text-slate-500">
                        {formatDate(c.ownershipExpiryDate)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white transition-shadow duration-200 hover:shadow-sm lg:col-span-4">
          <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
            <h3 className="text-base font-semibold text-slate-900">Follow-ups Due</h3>
            <CalendarClock className="h-4 w-4 text-slate-400" />
          </div>
          {data.upcomingFollowUps.length === 0 ? (
            <p className="px-6 py-10 text-center text-sm text-slate-500">
              All scheduled follow-ups are up to date.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.upcomingFollowUps.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onOpenClient(c.id)}
                  className="group block w-full px-6 py-3.5 text-left transition-colors duration-150 hover:bg-slate-50"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-sm font-medium text-slate-900 transition-colors group-hover:text-[#0F766E]">
                      {c.name}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-[#B45309] shrink-0">
                      {formatDate(c.nextFollowUpDate)}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-slate-500">
                    {c.followUpReason || c.projectName || c.recordNumber}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
