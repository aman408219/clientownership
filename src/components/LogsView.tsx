import React, { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { api, ApiError } from '../api';
import type { AuditLogRecord, PublicUser, SearchLogRecord } from '../types';
import { EmptyState, formatDateTime } from './SharedUI';

interface LogsViewProps {
  user: PublicUser;
  refreshSignal: number;
}

export function LogsView({ user, refreshSignal }: LogsViewProps) {
  const isAdmin = user.role === 'admin';
  const [tab, setTab] = useState<'searches' | 'audit'>('searches');
  const [searchLogs, setSearchLogs] = useState<SearchLogRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [filterText, setFilterText] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function load() {
    setError('');
    try {
      const sRes = await api.listSearchLogs();
      setSearchLogs(sRes.logs);
      if (isAdmin) {
        const aRes = await api.listAuditLogs();
        setAuditLogs(aRes.logs);
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Unable to load logs.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [isAdmin, refreshSignal]);

  const q = filterText.trim().toLowerCase();

  const filteredSearches = searchLogs.filter(
    (s) =>
      !q ||
      s.normalizedPhone.includes(q) ||
      s.userName.toLowerCase().includes(q) ||
      (s.existingClientRecordNumber || '').toLowerCase().includes(q)
  );
  const filteredAudit = auditLogs.filter(
    (a) =>
      !q ||
      a.action.toLowerCase().includes(q) ||
      a.actorName.toLowerCase().includes(q) ||
      a.details.toLowerCase().includes(q)
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end">
        <div>
          <h2 className="font-display text-2xl font-semibold text-slate-900">
            {isAdmin ? 'Search & Audit Logs' : 'Search Logs'}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {isAdmin
              ? 'Trace every client phone check and administrative action across the registry.'
              : 'History of phone-number lookups performed from your account.'}
          </p>
        </div>

        {isAdmin && (
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 shadow-xs">
            <button
              type="button"
              onClick={() => setTab('searches')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                tab === 'searches'
                  ? 'bg-[#0F172A] text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              Search Log ({searchLogs.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('audit')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                tab === 'audit'
                  ? 'bg-[#0F172A] text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              Audit Log ({auditLogs.length})
            </button>
          </div>
        )}
      </div>

      <div className="relative w-full sm:max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
        <input
          type="search"
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          placeholder={
            tab === 'audit'
              ? 'Search actor, action, or details...'
              : 'Search phone number, user, or record...'
          }
          className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none"
        />
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#B91C1C]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-56 animate-pulse rounded-xl border border-slate-200 bg-white" />
      ) : tab === 'searches' || !isAdmin ? (
        filteredSearches.length === 0 ? (
          <EmptyState
            title="No phone checks logged"
            description="Every phone-number lookup through Check Client is recorded here."
          />
        ) : (
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="max-h-[calc(100dvh-280px)] min-h-[260px] overflow-auto overscroll-x-contain">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-medium text-slate-500 shadow-[inset_0_-1px_0_#e2e8f0]">
                  <tr>
                    <th className="px-5 py-3">Timestamp</th>
                    <th className="px-4 py-3">Phone Searched</th>
                    <th className="px-4 py-3">User</th>
                    <th className="px-4 py-3">Result</th>
                    <th className="px-5 py-3 text-right">Matched Record</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredSearches.map((s) => (
                    <tr key={s.id} className="transition-colors duration-150 hover:bg-teal-50/30">
                      <td className="px-5 py-3.5 font-mono text-xs text-slate-500 whitespace-nowrap">
                        {formatDateTime(s.timestamp)}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs font-medium text-slate-900">
                        {s.normalizedPhone}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-700">
                        <span className="font-medium text-slate-900">{s.userName}</span>{' '}
                        <span className="text-slate-400">· {s.userRole}</span>
                      </td>
                      <td className="px-4 py-3.5 text-xs font-medium">
                        <span className={s.found ? 'text-[#B45309]' : 'text-[#15803D]'}>
                          {s.found ? 'Already Registered' : 'Available'}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-xs text-slate-600">
                        {s.existingClientRecordNumber || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : filteredAudit.length === 0 ? (
        <EmptyState
          title="No audit events found"
          description="Administrative edits, transfers, rulings, and settings changes appear here."
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="max-h-[calc(100dvh-280px)] min-h-[260px] overflow-auto overscroll-x-contain">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-medium text-slate-500 shadow-[inset_0_-1px_0_#e2e8f0]">
                <tr>
                  <th className="px-5 py-3">Timestamp</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-5 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredAudit.map((a) => (
                  <tr key={a.id} className="transition-colors duration-150 hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-500 whitespace-nowrap">
                      {formatDateTime(a.timestamp)}
                    </td>
                    <td className="px-4 py-3.5 text-xs whitespace-nowrap">
                      <span className="font-medium text-slate-900">{a.actorName}</span>{' '}
                      <span className="text-slate-400">· {a.actorRole}</span>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                      {a.action}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-700">{a.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

