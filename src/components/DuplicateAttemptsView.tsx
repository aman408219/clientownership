import React, { useEffect, useState } from 'react';
import { Scale, Search } from 'lucide-react';
import { toast } from 'react-toastify';
import { api, ApiError } from '../api';
import type { DuplicateAttemptRecord, PublicUser } from '../types';
import { EmptyState, formatDateTime, Modal } from './SharedUI';

interface DuplicateAttemptsViewProps {
  user: PublicUser;
  onDataChanged: () => void;
  refreshSignal: number;
}

export function DuplicateAttemptsView({
  user,
  onDataChanged,
  refreshSignal,
}: DuplicateAttemptsViewProps) {
  const isAdmin = user.role === 'admin';
  const [includeCleared, setIncludeCleared] = useState(false);
  const [attempts, setAttempts] = useState<DuplicateAttemptRecord[]>([]);
  const [filterText, setFilterText] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Initiate dispute from duplicate attempt
  const [disputeDup, setDisputeDup] = useState<DuplicateAttemptRecord | null>(null);
  const [disputeNote, setDisputeNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function load() {
    try {
      const res = await api.listDuplicateAttempts(includeCleared);
      setAttempts(res.attempts);
      setError('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Unable to load duplicate attempts.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [includeCleared, refreshSignal]);

  async function handleOpenDisputeFromAttempt(e: React.FormEvent) {
    e.preventDefault();
    if (!disputeDup) return;
    setSubmitting(true);
    try {
      await api.createDispute({
        clientId: disputeDup.existingClientId,
        claimantId: disputeDup.attemptingUserId,
        duplicateAttemptId: disputeDup.id,
        note: disputeNote.trim(),
      });
      setDisputeDup(null);
      setDisputeNote('');
      toast.success('Dispute initiated from duplicate attempt.');
      await load();
      onDataChanged();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not create dispute.');
    } finally {
      setSubmitting(false);
    }
  }

  const q = filterText.trim().toLowerCase();
  const filtered = attempts.filter(
    (d) =>
      !q ||
      d.normalizedPhone.includes(q) ||
      d.attemptingUserName.toLowerCase().includes(q) ||
      d.existingClientRecordNumber.toLowerCase().includes(q) ||
      d.existingClientName.toLowerCase().includes(q) ||
      d.existingOwnerName.toLowerCase().includes(q)
  );

  const activeCount = attempts.filter((a) => !a.cleared).length;
  const clearedCount = attempts.filter((a) => a.cleared).length;

  return (
    <div className="space-y-6">
      {/* Simple, dedicated header */}
      <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-5 sm:flex-row sm:items-end">
        <div>
          <h2 className="font-display text-2xl font-semibold text-slate-900">
            {isAdmin ? 'Duplicate Attempts' : 'My Duplicate Attempts'}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {isAdmin
              ? 'Blocked registration attempts on already-owned phone numbers. Escalate any conflict into an ownership dispute.'
              : 'Blocked attempts where a phone number you submitted was already registered under another owner.'}
          </p>
        </div>

        <div className="flex items-center gap-4 text-xs text-slate-500 shrink-0">
          <span>
            <strong className="font-mono text-[#B91C1C] tabular-nums">{activeCount}</strong> blocked
          </span>
          {includeCleared && (
            <>
              <span>·</span>
              <span>
                <strong className="font-mono text-slate-700 tabular-nums">{clearedCount}</strong> cleared
              </span>
            </>
          )}
        </div>
      </div>

      {/* Clean toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Search phone, user, client, or owner..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none"
          />
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600 select-none">
          <input
            type="checkbox"
            checked={includeCleared}
            onChange={(e) => setIncludeCleared(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 accent-[#0F766E]"
          />
          Show cleared attempts
        </label>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#B91C1C]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-56 animate-pulse rounded-xl border border-slate-200 bg-white" />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No duplicate attempts found"
          description={
            includeCleared
              ? 'No blocked or cleared duplicate registration attempts match your search.'
              : 'No active blocked duplicate registration attempts right now.'
          }
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="max-h-[calc(100dvh-280px)] min-h-[260px] overflow-auto overscroll-x-contain">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-medium text-slate-500 shadow-[inset_0_-1px_0_#e2e8f0]">
                <tr>
                  <th className="px-5 py-3">Timestamp</th>
                  <th className="px-4 py-3">Phone Number</th>
                  <th className="px-4 py-3">Attempted By</th>
                  <th className="px-4 py-3">Existing Client</th>
                  <th className="px-4 py-3">Current Owner</th>
                  <th className="px-5 py-3 text-right">{isAdmin ? 'Action' : 'Status'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((d) => (
                  <tr key={d.id} className="transition-colors duration-150 hover:bg-teal-50/30">
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-500 whitespace-nowrap">
                      {formatDateTime(d.timestamp)}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs font-medium text-slate-900">
                      {d.normalizedPhone}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-700">
                      <span className="font-medium text-slate-900">{d.attemptingUserName}</span>{' '}
                      <span className="text-slate-400">· {d.attemptingUserRole}</span>
                    </td>
                    <td className="px-4 py-3.5 text-xs">
                      <span className="font-mono font-medium text-slate-800">
                        {d.existingClientRecordNumber}
                      </span>{' '}
                      <span className="text-slate-500">{d.existingClientName}</span>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-700">{d.existingOwnerName}</td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      {d.cleared ? (
                        <span className="text-xs text-slate-400">Cleared</span>
                      ) : d.openDisputeNumber ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F766E]">
                          <Scale className="h-3.5 w-3.5" />
                          Dispute Open · <span className="font-mono">{d.openDisputeNumber}</span>
                        </span>
                      ) : isAdmin ? (
                        <button
                          type="button"
                          onClick={() => {
                            setDisputeDup(d);
                            setDisputeNote(
                              `Initiated from duplicate attempt on ${d.normalizedPhone} by ${d.attemptingUserName}.`
                            );
                          }}
                          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:border-[#0F766E] hover:text-[#0F766E]"
                        >
                          <Scale className="h-3.5 w-3.5" />
                          Start Dispute
                        </button>
                      ) : (
                        <span className="text-xs font-semibold text-[#B91C1C]">Blocked</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={Boolean(disputeDup)}
        title="Initiate Dispute from Duplicate Attempt"
        subtitle={
          disputeDup
            ? `${disputeDup.existingClientRecordNumber} · Claimant: ${disputeDup.attemptingUserName}`
            : undefined
        }
        onClose={() => {
          if (!submitting) setDisputeDup(null);
        }}
      >
        <form onSubmit={handleOpenDisputeFromAttempt} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700">Dispute Note</label>
            <textarea
              required
              rows={3}
              value={disputeNote}
              onChange={(e) => setDisputeNote(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-[#0F766E] focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => setDisputeDup(null)}
              className="rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-[#0F766E] px-4 py-2 text-sm font-medium text-white hover:bg-[#115E59] disabled:opacity-50"
            >
              {submitting ? 'Opening...' : 'Open Dispute'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
