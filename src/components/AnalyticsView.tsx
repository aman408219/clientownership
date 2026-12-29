import React, { useEffect, useState } from 'react';
import { api, ApiError } from '../api';
import type { AnalyticsData } from '../types';
import {
  AnimatedValue,
  DonutBreakdown,
  formatCurrencyINR,
  HorizontalDistribution,
  StatusText,
  TrendBarChart,
} from './SharedUI';

export function AnalyticsView({ refreshSignal }: { refreshSignal: number }) {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [error, setError] = useState('');
  const [chartMode, setChartMode] = useState<'bar' | 'area'>('area');

  useEffect(() => {
    api
      .analytics()
      .then((res) => {
        setData(res);
        setError('');
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Unable to load analytics.'));
  }, [refreshSignal]);

  if (error) {
    return (
      <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#B91C1C]">
        {error}
      </div>
    );
  }
  if (!data) {
    return <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white" />;
  }

  const t = data.totals;
  const totalSource = Math.max(1, t.directCount + t.brokerCount);

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-5">
        <h2 className="font-display text-2xl font-semibold text-slate-900">
          Company Analytics & Leaderboard
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Consolidated performance across internal sales agents, external channel partners, disputes, and projects.
        </p>
      </div>

      {/* Animated Headline Metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#0F766E]/35 hover:shadow-md">
          <p className="text-xs font-medium text-slate-500">Registry Volume</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            <AnimatedValue value={t.clients} />
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {t.active} active · {t.converted} converted · {t.deadLeads} dead
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#15803D]/35 hover:shadow-md">
          <p className="text-xs font-medium text-slate-500">Total Booking Value</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            <AnimatedValue value={t.totalBookingValue} currency />
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Direct: {t.directCount} ({Math.round((t.directCount / totalSource) * 100)}%) · Broker:{' '}
            {t.brokerCount} ({Math.round((t.brokerCount / totalSource) * 100)}%)
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#B45309]/35 hover:shadow-md">
          <p className="text-xs font-medium text-slate-500">Dispute Outcomes</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            <AnimatedValue value={t.disputesTotal} />
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {t.disputesOpen} open · {t.disputesResolvedKeep} kept · {t.disputesResolvedTransfer}{' '}
            transferred
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md">
          <p className="text-xs font-medium text-slate-500">Duplicate Protection</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            <AnimatedValue value={t.duplicatesTotal} />
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {t.duplicatesActive} active attempts · {t.searchesTotal} total checks
          </p>
        </div>
      </div>

      {/* Main Trend & Funnel */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-6 transition-shadow duration-200 hover:shadow-sm lg:col-span-7">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">14-Day Registration Velocity</h3>
              <p className="text-xs text-slate-500">Hover chart points for exact daily share</p>
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              {(['bar', 'area'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setChartMode(m)}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition-all duration-150 ${
                    chartMode === m
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m === 'area' ? 'Trend Line' : 'Bar'}
                </button>
              ))}
            </div>
          </div>
          <TrendBarChart data={data.trend14Days} mode={chartMode} />
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-6 transition-shadow duration-200 hover:shadow-sm lg:col-span-5">
          <h3 className="text-base font-semibold text-slate-900">Sales Pipeline Funnel</h3>
          <p className="mb-4 text-xs text-slate-500">Client distribution and recorded value</p>
          <HorizontalDistribution
            items={data.pipelineCounts.map((p) => ({
              label: p.stage,
              count: p.count,
              secondary: p.bookingValue > 0 ? formatCurrencyINR(p.bookingValue) : undefined,
              color: p.stage === 'Sold' || p.stage === 'Booked' ? '#15803D' : '#0F766E',
            }))}
          />
        </div>
      </div>

      {/* Interactive Donut Breakdowns */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-6 transition-shadow duration-200 hover:shadow-sm">
          <h3 className="mb-1 text-base font-semibold text-slate-900">
            Registration Source Split
          </h3>
          <p className="mb-5 text-xs text-slate-500">
            Hover arcs or legend rows to compare Direct vs. Broker volume
          </p>
          <DonutBreakdown
            centerLabel="Clients"
            segments={[
              { label: 'Direct (Agents)', value: t.directCount, color: '#0F766E' },
              { label: 'Broker Partners', value: t.brokerCount, color: '#334155' },
            ]}
          />
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-6 transition-shadow duration-200 hover:shadow-sm">
          <h3 className="mb-1 text-base font-semibold text-slate-900">
            Dispute Resolution Breakdown
          </h3>
          <p className="mb-5 text-xs text-slate-500">
            Active review queue versus finalized rulings
          </p>
          <DonutBreakdown
            centerLabel="Disputes"
            segments={[
              { label: 'Open / Review', value: t.disputesOpen, color: '#B45309' },
              { label: 'Kept Owner', value: t.disputesResolvedKeep, color: '#0F766E' },
              { label: 'Transferred', value: t.disputesResolvedTransfer, color: '#15803D' },
              { label: 'Rejected', value: t.disputesRejected, color: '#B91C1C' },
            ]}
          />
        </div>
      </div>

      {/* Partner Leaderboard */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white transition-shadow duration-200 hover:shadow-sm">
        <div className="border-b border-slate-100 px-6 py-4">
          <h3 className="text-base font-semibold text-slate-900">
            Agent & Broker Leaderboard
          </h3>
        </div>
        <div className="max-h-[420px] overflow-auto overscroll-x-contain">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-medium text-slate-500 shadow-[inset_0_-1px_0_#e2e8f0]">
              <tr>
                <th className="px-6 py-3">Partner</th>
                <th className="px-4 py-3">Role / KYC</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right">Active</th>
                <th className="px-4 py-3 text-right">Booked / Sold</th>
                <th className="px-4 py-3 text-right">Booking Value</th>
                <th className="px-4 py-3 text-right">Duplicates</th>
                <th className="px-6 py-3 text-right">Disputes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.leaderboard.map((row) => (
                <tr key={row.userId} className="transition-colors duration-150 hover:bg-teal-50/30">
                  <td className="px-6 py-3">
                    <p className="font-medium text-slate-900">{row.name}</p>
                    <p className="text-xs text-slate-500">
                      {row.company || row.loginId}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <span className="capitalize text-slate-700">{row.role}</span> ·{' '}
                    <StatusText value={row.kycStatus} />
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                    {row.totalRegistrations}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                    {row.activeClients}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-[#15803D]">
                    {row.convertedOrSold}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-800">
                    {formatCurrencyINR(row.bookingValue)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600">
                    {row.duplicateAttempts}
                  </td>
                  <td className="px-6 py-3 text-right font-mono tabular-nums text-slate-600">
                    {row.disputesRaised}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Project Performance */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white transition-shadow duration-200 hover:shadow-sm">
        <div className="border-b border-slate-100 px-6 py-4">
          <h3 className="text-base font-semibold text-slate-900">Project Performance Summary</h3>
        </div>
        <div className="max-h-[420px] overflow-auto overscroll-x-contain">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-medium text-slate-500 shadow-[inset_0_-1px_0_#e2e8f0]">
              <tr>
                <th className="px-6 py-3">Project</th>
                <th className="px-4 py-3">Type / Status</th>
                <th className="px-4 py-3 text-right">Linked Clients</th>
                <th className="px-4 py-3 text-right">Booked</th>
                <th className="px-4 py-3 text-right">Sold</th>
                <th className="px-6 py-3 text-right">Available Units</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.projectStats.map((p) => (
                <tr key={p.projectId} className="transition-colors duration-150 hover:bg-teal-50/30">
                  <td className="px-6 py-3">
                    <p className="font-medium text-slate-900">{p.name}</p>
                    <p className="text-xs text-slate-500">{p.city}</p>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {p.propertyType} · <StatusText value={p.status} />
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-800">
                    {p.linked}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-800">
                    {p.booked}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-[#15803D]">
                    {p.sold}
                  </td>
                  <td className="px-6 py-3 text-right font-mono tabular-nums text-slate-700">
                    {p.availableUnits}/{p.totalUnits}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
