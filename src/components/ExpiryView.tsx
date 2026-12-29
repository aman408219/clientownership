import React, { useEffect, useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { toast } from 'react-toastify';
import { api, ApiError } from '../api';
import type { ClientRecord, PublicUser, RegistrySettings } from '../types';
import { daysRemaining, EmptyState, formatDate, Modal, StatusText } from './SharedUI';

interface ExpiryViewProps {
  user: PublicUser;
  settings: RegistrySettings;
  onOpenClient: (id: string) => void;
  onDataChanged: () => void;
  refreshSignal: number;
}

export function ExpiryView({
  user,
  settings,
  onOpenClient,
  onDataChanged,
  refreshSignal,
}: ExpiryViewProps) {
  const isAdmin = user.role === 'admin';
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [filter, setFilter] = useState<'all' | 'pending' | 'soon' | 'expired'>('all');
  const [error, setError] = useState('');

  const [renewTarget, setRenewTarget] = useState<ClientRecord | null>(null);
  const [renewReason, setRenewReason] = useState('');

  async function load() {
    try {
      const res = await api.listClients();
      setClients(res.clients.filter((c) => c.status !== 'Dead Lead'));
      setError('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Unable to load expiry records.');
    }
  }

  useEffect(() => {
    load();
  }, [refreshSignal]);

  const enriched = clients
    .map((c) => ({ client: c, daysLeft: daysRemaining(c.ownershipExpiryDate) }))
    .sort((a, b) => a.daysLeft - b.daysLeft);

  const visible = enriched.filter(({ client, daysLeft }) => {
    if (filter === 'pending') return client.renewalRequest?.status === 'Pending';
    if (filter === 'soon')
      return client.status !== 'Expired' && daysLeft <= settings.renewalWindowDays;
    if (filter === 'expired') return client.status === 'Expired' || daysLeft <= 0;
    return true;
  });

  async function submitRenewalRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!renewTarget) return;
    try {
      await api.requestRenewal(renewTarget.id, renewReason.trim());
      setRenewTarget(null);
      setRenewReason('');
      toast.success('Renewal request sent to administrators.');
      load();
      onDataChanged();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not request renewal.');
    }
  }

  async function handleAdminDecision(id: string, decision: 'approve' | 'reject') {
    try {
      await api.decideRenewal(
        id,
        decision,
        decision === 'approve'
          ? `Approved via expiry queue (+${settings.ownershipValidityDays} days).`
          : 'Declined via expiry queue.'
      );
      toast.success(decision === 'approve' ? 'Ownership renewed.' : 'Renewal request rejected.');
      load();
      onDataChanged();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Action failed.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end">
        <div>
          <h2 className="font-display text-2xl font-semibold text-slate-900">
            {isAdmin ? 'Ownership Expiry & Renewals' : 'My Ownership Expiry'}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Validity: <span className="font-mono">{settings.ownershipValidityDays}d</span> · Warning
            at <span className="font-mono">{settings.expiryWarningDays}d</span> · Renewal window:{' '}
            <span className="font-mono">{settings.renewalWindowDays}d</span> before expiry. Dead
            Lead records are excluded.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
          {(
            [
              ['all', 'All'],
              ['pending', 'Pending Renewal'],
              ['soon', `≤ ${settings.renewalWindowDays}d`],
              ['expired', 'Expired'],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setFilter(k)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                filter === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#B91C1C]">
          {error}
        </div>
      )}

      {visible.length === 0 ? (
        <EmptyState
          title="No clients in this expiry bucket"
          description="Try switching filter tabs to inspect other active or approaching-expiry records."
        />
      ) : (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="max-h-[calc(100dvh-290px)] min-h-[260px] overflow-auto overscroll-x-contain">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-medium text-slate-500 shadow-[inset_0_-1px_0_#e2e8f0]">
                <tr>
                  <th className="px-5 py-3">Record</th>
                  <th className="px-4 py-3">Client</th>
                  {isAdmin && <th className="px-4 py-3">Owner</th>}
                  <th className="px-4 py-3">Expiry Date</th>
                  <th className="px-4 py-3 text-right">Days Left</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Renewal Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visible.map(({ client, daysLeft }) => {
                  const eligible =
                    !isAdmin &&
                    client.ownerId === user.id &&
                    daysLeft <= settings.renewalWindowDays &&
                    !client.renewalRequest;
                  return (
                    <tr key={client.id} className="transition-colors duration-150 hover:bg-teal-50/30">
                      <td className="px-5 py-3 font-mono text-xs text-slate-700">
                        <button
                          type="button"
                          onClick={() => onOpenClient(client.id)}
                          className="hover:text-[#0F766E] hover:underline"
                        >
                          {client.recordNumber}
                        </button>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{client.name}</p>
                        <p className="font-mono text-xs text-slate-500">{client.normalizedPhone}</p>
                      </td>
                      {isAdmin && (
                        <td className="px-4 py-3 text-xs text-slate-700">{client.ownerName}</td>
                      )}
                      <td className="px-4 py-3 font-mono text-xs text-slate-700">
                        {formatDate(client.ownershipExpiryDate)}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums ${
                          daysLeft <= 0
                            ? 'text-[#B91C1C]'
                            : daysLeft <= settings.expiryWarningDays
                            ? 'text-[#B45309]'
                            : 'text-slate-700'
                        }`}
                      >
                        {daysLeft <= 0 ? `${daysLeft}d` : `${daysLeft}d`}
                      </td>
                      <td className="px-4 py-3">
                        <StatusText value={client.status} />
                      </td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        {client.renewalRequest?.status === 'Pending' ? (
                          isAdmin ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleAdminDecision(client.id, 'approve')}
                                className="rounded bg-[#0F766E] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#115E59]"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => handleAdminDecision(client.id, 'reject')}
                                className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-[#B91C1C] hover:bg-red-50"
                              >
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs font-medium text-[#B45309]">
                              Pending Review
                            </span>
                          )
                        ) : eligible ? (
                          <button
                            type="button"
                            onClick={() => setRenewTarget(client)}
                            className="inline-flex items-center gap-1 rounded-md border border-[#0F766E] px-3 py-1 text-xs font-medium text-[#0F766E] hover:bg-teal-50"
                          >
                            <CalendarClock className="h-3.5 w-3.5" />
                            Request Renewal
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">
                            {isAdmin ? '—' : `Opens at ≤${settings.renewalWindowDays}d`}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={Boolean(renewTarget)}
        title="Request Ownership Renewal"
        subtitle={
          renewTarget
            ? `${renewTarget.recordNumber} · ${renewTarget.name}`
            : undefined
        }
        onClose={() => setRenewTarget(null)}
      >
        <form onSubmit={submitRenewalRequest} className="space-y-4">
          <p className="text-sm text-slate-600">
            Approved renewals extend validity by{' '}
            <span className="font-mono font-semibold text-slate-900">
              {settings.ownershipValidityDays} days
            </span>
            .
          </p>
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Reason for Renewal (required)
            </label>
            <textarea
              required
              rows={3}
              value={renewReason}
              onChange={(e) => setRenewReason(e.target.value)}
              placeholder="e.g. Second site visit scheduled with buyer family next week."
              className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-[#0F766E] focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRenewTarget(null)}
              className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-md bg-[#0F766E] px-4 py-2 text-sm font-medium text-white hover:bg-[#115E59]"
            >
              Submit Request
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
