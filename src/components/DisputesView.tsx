import React, { useEffect, useState } from 'react';
import { MessageSquare, Plus } from 'lucide-react';
import { toast } from 'react-toastify';
import { api, ApiError } from '../api';
import {
  DISPUTE_STATUSES,
  type ClientRecord,
  type DisputeOutcome,
  type DisputeRecord,
  type DisputeStatus,
  type PublicUser,
} from '../types';
import { EmptyState, formatDateTime, Modal, StatusText } from './SharedUI';

interface DisputesViewProps {
  user: PublicUser;
  onDataChanged: () => void;
  refreshSignal: number;
}

export function DisputesView({ user, onDataChanged, refreshSignal }: DisputesViewProps) {
  const isAdmin = user.role === 'admin';
  const [disputes, setDisputes] = useState<DisputeRecord[]>([]);
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState('');

  // Comment & Admin actions
  const [comment, setComment] = useState('');
  const [nextStatus, setNextStatus] = useState<DisputeStatus>('Under Review');
  const [statusNote, setStatusNote] = useState('');
  const [outcome, setOutcome] = useState<DisputeOutcome>('Keep');
  const [resolveReason, setResolveReason] = useState('');

  // Create dispute modal (Admin on behalf of claimant)
  const [createOpen, setCreateOpen] = useState(false);
  const [cClientId, setCClientId] = useState('');
  const [cClaimantId, setCClaimantId] = useState('');
  const [cNote, setCNote] = useState('');
  const [cEvidence, setCEvidence] = useState('');

  async function load() {
    try {
      const res = await api.listDisputes();
      setDisputes(res.disputes);
      if (!selectedId && res.disputes.length > 0) {
        setSelectedId(res.disputes[0].id);
      }
      setError('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Unable to load disputes.');
    }
  }

  useEffect(() => {
    load();
    if (isAdmin) {
      api.listClients().then((r) => setClients(r.clients)).catch(() => {});
      api.listUsers().then((r) => setUsers(r.users)).catch(() => {});
    }
  }, [isAdmin, refreshSignal]);

  const filtered =
    statusFilter === 'all' ? disputes : disputes.filter((d) => d.status === statusFilter);
  const selected = disputes.find((d) => d.id === selectedId) || null;

  async function handleComment(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !comment.trim()) return;
    try {
      const res = await api.addDisputeComment(selected.id, comment.trim());
      setDisputes((prev) => prev.map((d) => (d.id === res.dispute.id ? res.dispute : d)));
      setComment('');
      toast.success('Comment posted.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to post comment.');
    }
  }

  async function handleStatusUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    try {
      const res = await api.updateDisputeStatus(selected.id, nextStatus, statusNote.trim());
      setDisputes((prev) => prev.map((d) => (d.id === res.dispute.id ? res.dispute : d)));
      setStatusNote('');
      toast.success(`Dispute status updated to ${nextStatus}.`);
      onDataChanged();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to update status.');
    }
  }

  async function handleResolve(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    try {
      const res = await api.resolveDispute(selected.id, outcome, resolveReason.trim());
      setDisputes((prev) => prev.map((d) => (d.id === res.dispute.id ? res.dispute : d)));
      setResolveReason('');
      toast.success(`Dispute resolved with outcome: ${outcome}.`);
      onDataChanged();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to resolve dispute.');
    }
  }

  async function handleCreateDispute(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await api.createDispute({
        clientId: cClientId,
        claimantId: cClaimantId,
        note: cNote.trim(),
        evidence: cEvidence.trim() || undefined,
      });
      setDisputes((prev) => [res.dispute, ...prev]);
      setSelectedId(res.dispute.id);
      setCreateOpen(false);
      setCClientId('');
      setCClaimantId('');
      setCNote('');
      setCEvidence('');
      toast.success(`Created dispute ${res.dispute.disputeNumber}.`);
      onDataChanged();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Unable to create dispute.');
    }
  }

  const claimants = users.filter((u) => u.role !== 'admin' && u.isActive);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end">
        <div>
          <h2 className="font-display text-2xl font-semibold text-slate-900">
            Ownership Disputes
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {isAdmin
              ? 'Review claims, exchange comments, update status, and issue final Keep or Transfer rulings.'
              : 'Track disputes you raised or claims opened against your registered clients. Raise a new dispute via Check Client.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
          >
            <option value="all">All Statuses</option>
            {DISPUTE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0F766E] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#115E59] whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Create Dispute
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#B91C1C]">
          {error}
        </div>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          title="No disputes found"
          description={
            isAdmin
              ? 'There are no ownership disputes matching the selected filter.'
              : 'You have no open or past disputes. Use Check Client to challenge an existing registration.'
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* List */}
          <div className="rounded-lg border border-slate-200 bg-white divide-y divide-slate-100 lg:col-span-5 self-start lg:max-h-[calc(100dvh-230px)] lg:overflow-y-auto overscroll-x-contain">
            {filtered.map((d) => {
              const active = d.id === selected?.id;
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(d.id);
                  }}
                  className={`block w-full px-5 py-4 text-left transition-colors duration-150 ${
                    active ? 'bg-teal-50/60' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-800">
                      {d.disputeNumber} · {d.clientRecordNumber}
                    </span>
                    <StatusText value={d.status} />
                  </div>
                  <p className="mt-1 text-sm font-medium text-slate-900">{d.clientName}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Claimant: {d.claimantName} vs Owner: {d.currentOwnerName}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-slate-400">
                    {formatDateTime(d.createdAt)}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Detail */}
          <div className="rounded-lg border border-slate-200 bg-white p-6 lg:col-span-7 space-y-6 lg:max-h-[calc(100dvh-230px)] lg:overflow-y-auto overscroll-x-contain">
            {!selected ? (
              <p className="text-sm text-slate-500">Select a dispute to inspect details.</p>
            ) : (
              <>
                <div className="border-b border-slate-100 pb-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-600">
                      {selected.disputeNumber} · {selected.clientRecordNumber}
                    </span>
                    <StatusText value={selected.status} />
                  </div>
                  <h3 className="mt-1 text-lg font-semibold text-slate-900">
                    {selected.clientName} ({selected.clientPhone})
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Current Owner: <span className="font-medium text-slate-800">{selected.currentOwnerName}</span>{' '}
                    · Claimant: <span className="font-medium text-slate-800">{selected.claimantName}</span>
                  </p>
                </div>

                <div className="space-y-3 text-sm">
                  <div>
                    <p className="text-xs font-medium text-slate-500">Claim Statement</p>
                    <p className="mt-1 text-slate-800">{selected.note}</p>
                  </div>
                  {selected.evidence && (
                    <div>
                      <p className="text-xs font-medium text-slate-500">Evidence Reference</p>
                      <p className="mt-1 text-slate-700">{selected.evidence}</p>
                    </div>
                  )}
                  {selected.resolutionReason && (
                    <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5 text-xs">
                      <p className="font-semibold text-slate-900">
                        Decision: {selected.resolutionOutcome || selected.status}
                      </p>
                      <p className="mt-1 text-slate-700">{selected.resolutionReason}</p>
                      <p className="mt-1 text-slate-500">
                        By {selected.resolvedByName} · {formatDateTime(selected.resolvedAt)}
                      </p>
                    </div>
                  )}
                </div>

                {/* Admin Workflow Controls */}
                {isAdmin && selected.status !== 'Resolved' && selected.status !== 'Rejected' && (
                  <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 md:grid-cols-2">
                    <form onSubmit={handleStatusUpdate} className="space-y-2.5">
                      <h4 className="text-xs font-semibold text-slate-900">Update Workflow Status</h4>
                      <select
                        value={nextStatus}
                        onChange={(e) => setNextStatus(e.target.value as DisputeStatus)}
                        className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs"
                      >
                        <option value="Open">Open</option>
                        <option value="Under Review">Under Review</option>
                        <option value="Awaiting Info">Awaiting Info</option>
                        <option value="Rejected">Rejected</option>
                      </select>
                      <input
                        type="text"
                        value={statusNote}
                        onChange={(e) => setStatusNote(e.target.value)}
                        placeholder="Note / rejection reason"
                        className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs"
                      />
                      <button
                        type="submit"
                        className="rounded-md border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
                      >
                        Update Status
                      </button>
                    </form>

                    <form onSubmit={handleResolve} className="space-y-2.5">
                      <h4 className="text-xs font-semibold text-slate-900">Resolve Dispute</h4>
                      <select
                        value={outcome}
                        onChange={(e) => setOutcome(e.target.value as DisputeOutcome)}
                        className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs"
                      >
                        <option value="Keep">Keep Current Owner</option>
                        <option value="Transfer">Transfer to Claimant</option>
                      </select>
                      <input
                        type="text"
                        required
                        value={resolveReason}
                        onChange={(e) => setResolveReason(e.target.value)}
                        placeholder="Mandatory resolution reason"
                        className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs"
                      />
                      <button
                        type="submit"
                        className="rounded-md bg-[#0F766E] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#115E59]"
                      >
                        Resolve Dispute
                      </button>
                    </form>
                  </div>
                )}

                {/* Comments */}
                <div className="border-t border-slate-100 pt-5 space-y-3">
                  <h4 className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                    <MessageSquare className="h-3.5 w-3.5" />
                    Comments ({selected.comments.length})
                  </h4>
                  <div className="space-y-3">
                    {selected.comments.map((c) => (
                      <div key={c.id} className="rounded-md bg-slate-50 px-3.5 py-2.5 text-sm">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="font-semibold text-slate-900">
                            {c.authorName} · {c.authorRole}
                          </span>
                          <span className="font-mono text-[11px] text-slate-400">
                            {formatDateTime(c.createdAt)}
                          </span>
                        </div>
                        <p className="mt-1 text-slate-700">{c.text}</p>
                      </div>
                    ))}
                  </div>
                  <form onSubmit={handleComment} className="flex gap-2">
                    <input
                      type="text"
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder="Add a comment to this dispute..."
                      className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-[#0F766E] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="rounded-md bg-[#0F766E] px-4 py-2 text-xs font-medium text-white hover:bg-[#115E59]"
                    >
                      Post
                    </button>
                  </form>
                </div>

                {/* Status History */}
                <div className="border-t border-slate-100 pt-4">
                  <h4 className="mb-2 text-xs font-semibold text-slate-900">Status History</h4>
                  <div className="space-y-1.5 text-xs text-slate-600">
                    {selected.statusHistory.map((h) => (
                      <div key={h.id} className="flex flex-wrap justify-between gap-2">
                        <span>
                          <span className="font-medium text-slate-900">{h.status}</span> —{' '}
                          {h.note || 'Updated'} ({h.actorName})
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">
                          {formatDateTime(h.timestamp)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      <Modal
        open={createOpen}
        title="Create Ownership Dispute"
        subtitle="Open a dispute on behalf of a claimant agent or broker"
        onClose={() => setCreateOpen(false)}
      >
        <form onSubmit={handleCreateDispute} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700">Client Record *</label>
            <select
              required
              value={cClientId}
              onChange={(e) => setCClientId(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">Select client</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.recordNumber} · {c.name} (Owner: {c.ownerName})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Claimant *</label>
            <select
              required
              value={cClaimantId}
              onChange={(e) => setCClaimantId(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">Select agent or broker</option>
              {claimants.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.role})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Dispute Note *</label>
            <textarea
              required
              rows={3}
              value={cNote}
              onChange={(e) => setCNote(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Evidence (optional)</label>
            <input
              type="text"
              value={cEvidence}
              onChange={(e) => setCEvidence(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-md bg-[#0F766E] px-4 py-2 text-sm font-medium text-white hover:bg-[#115E59]"
            >
              Open Dispute
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
