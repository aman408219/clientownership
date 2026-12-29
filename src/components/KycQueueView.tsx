import React, { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { api, ApiError } from '../api';
import type { KycStatus, PublicUser } from '../types';
import { EmptyState, formatDateTime, StatusText } from './SharedUI';

interface KycQueueViewProps {
  onDataChanged: () => void;
  refreshSignal: number;
}

export function KycQueueView({ onDataChanged, refreshSignal }: KycQueueViewProps) {
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [filter, setFilter] = useState<'all' | KycStatus>('Pending');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  async function load() {
    try {
      const res = await api.listUsers();
      const nonAdmins = res.users.filter((u) => u.role !== 'admin');
      setUsers(nonAdmins);
      if (!selectedId && nonAdmins.length > 0) {
        const firstPending = nonAdmins.find((u) => u.kycStatus === 'Pending') || nonAdmins[0];
        setSelectedId(firstPending.id);
      }
      setError('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Unable to load KYC queue.');
    }
  }

  useEffect(() => {
    load();
  }, [refreshSignal]);

  const filtered = filter === 'all' ? users : users.filter((u) => u.kycStatus === filter);
  const selected = users.find((u) => u.id === selectedId) || null;

  async function handleReview(status: KycStatus) {
    if (!selected) return;
    try {
      const res = await api.reviewKyc(selected.id, status, reason.trim());
      setUsers((prev) => prev.map((u) => (u.id === res.user.id ? res.user : u)));
      setReason('');
      toast.success(`Set KYC status for ${res.user.name} to ${status}.`);
      onDataChanged();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to update KYC status.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end">
        <div>
          <h2 className="font-display text-2xl font-semibold text-slate-900">KYC Review Queue</h2>
          <p className="mt-1 text-sm text-slate-600">
            Verify submitted RERA registration, PAN, address, and bank details for agents and external brokers.
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
          {(['Pending', 'Verified', 'Rejected', 'all'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setFilter(k)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                filter === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {k === 'all' ? 'All' : k}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#B91C1C]">
          {error}
        </div>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          title="No accounts in this KYC queue"
          description="Try selecting another status filter to view all partner submissions."
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-lg border border-slate-200 bg-white divide-y divide-slate-100 lg:col-span-5 self-start lg:max-h-[calc(100dvh-230px)] lg:overflow-y-auto overscroll-x-contain">
            {filtered.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => {
                  setSelectedId(u.id);
                  setReason('');
                }}
                className={`block w-full px-5 py-4 text-left transition-colors duration-150 ${
                  selected?.id === u.id ? 'bg-teal-50/60' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-900">{u.name}</span>
                  <StatusText value={u.kycStatus} />
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  {u.role} · {u.company || u.loginId}
                </p>
                {u.kycDetails.submittedAt && (
                  <p className="mt-1 font-mono text-[11px] text-slate-400">
                    Submitted {formatDateTime(u.kycDetails.submittedAt)}
                  </p>
                )}
              </button>
            ))}
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-6 lg:col-span-7 space-y-6 lg:max-h-[calc(100dvh-230px)] lg:overflow-y-auto overscroll-x-contain">
            {!selected ? (
              <p className="text-sm text-slate-500">Select an account to review KYC details.</p>
            ) : (
              <>
                <div className="flex items-start justify-between border-b border-slate-100 pb-4">
                  <div>
                    <h3 className="text-lg font-semibold text-slate-900">{selected.name}</h3>
                    <p className="text-xs text-slate-500">
                      {selected.role} · {selected.company || '—'} ·{' '}
                      <span className="font-mono">{selected.loginId}</span>
                    </p>
                  </div>
                  <StatusText value={selected.kycStatus} />
                </div>

                <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs text-slate-500">RERA Number</dt>
                    <dd className="mt-0.5 font-mono text-slate-900">
                      {selected.kycDetails.reraNumber || 'Not submitted'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">PAN</dt>
                    <dd className="mt-0.5 font-mono text-slate-900">
                      {selected.kycDetails.pan || 'Not submitted'}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-slate-500">Registered Address</dt>
                    <dd className="mt-0.5 text-slate-800">
                      {selected.kycDetails.address || 'Not submitted'}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-slate-500">Bank Details</dt>
                    <dd className="mt-0.5 text-slate-800">
                      {selected.kycDetails.bankDetails || 'Not submitted'}
                    </dd>
                  </div>
                </dl>

                <div className="border-t border-slate-100 pt-5 space-y-3">
                  <label className="block text-xs font-medium text-slate-700">
                    Review Note / Rejection Reason (optional)
                  </label>
                  <input
                    type="text"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Add verification note or reason for rejection"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleReview('Verified')}
                      className="rounded-md bg-[#0F766E] px-4 py-2 text-xs font-medium text-white hover:bg-[#115E59]"
                    >
                      Verify KYC
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReview('Rejected')}
                      className="rounded-md border border-red-300 bg-white px-4 py-2 text-xs font-medium text-[#B91C1C] hover:bg-red-50"
                    >
                      Reject KYC
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReview('Pending')}
                      className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Mark Pending
                    </button>
                  </div>
                </div>

                <div className="border-t border-slate-100 pt-4">
                  <h4 className="mb-2 text-xs font-semibold text-slate-900">Review History</h4>
                  {selected.kycDetails.history.length === 0 ? (
                    <p className="text-xs text-slate-500">No KYC review history yet.</p>
                  ) : (
                    <div className="space-y-1.5 text-xs text-slate-600">
                      {selected.kycDetails.history.map((h) => (
                        <div key={h.id} className="flex flex-wrap justify-between gap-2">
                          <span>
                            <span className="font-medium text-slate-900">{h.status}</span> —{' '}
                            {h.reason || 'Status updated'} ({h.actorName})
                          </span>
                          <span className="font-mono text-[11px] text-slate-400">
                            {formatDateTime(h.timestamp)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
