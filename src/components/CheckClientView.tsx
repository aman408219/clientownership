import React, { useState } from 'react';
import { CheckCircle2, FileSearch, Scale, ShieldAlert, UserPlus } from 'lucide-react';
import { toast } from 'react-toastify';
import { api, ApiError } from '../api';
import type { CheckClientResponse, PublicUser, RegistrySettings } from '../types';
import { formatDate, Modal, StatusText } from './SharedUI';

interface CheckClientViewProps {
  user: PublicUser;
  settings: RegistrySettings;
  onProceedToRegister: (phone: string) => void;
  onDisputeCreated: () => void;
}

export function CheckClientView({
  user,
  settings,
  onProceedToRegister,
  onDisputeCreated,
}: CheckClientViewProps) {
  const [phone, setPhone] = useState('');
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<CheckClientResponse | null>(null);

  // Raise Dispute modal state
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeNote, setDisputeNote] = useState('');
  const [disputeEvidence, setDisputeEvidence] = useState('');
  const [disputeSubmitting, setDisputeSubmitting] = useState(false);

  async function handleCheck(e: React.FormEvent) {
    e.preventDefault();
    setChecking(true);
    try {
      const res = await api.checkClient(phone);
      setResult(res);
    } catch (err) {
      setResult(null);
      toast.error(err instanceof ApiError ? err.message : 'Unable to check phone number.');
    } finally {
      setChecking(false);
    }
  }

  async function handleRaiseDispute(e: React.FormEvent) {
    e.preventDefault();
    if (!result?.existing) return;
    setDisputeSubmitting(true);
    try {
      await api.createDispute({
        clientId: result.existing.clientId,
        note: disputeNote.trim(),
        evidence: disputeEvidence.trim() || undefined,
      });
      setDisputeOpen(false);
      setDisputeNote('');
      setDisputeEvidence('');
      toast.success('Ownership dispute submitted and routed to the administrator.');
      onDisputeCreated();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Unable to create dispute.');
    } finally {
      setDisputeSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="border-b border-slate-200 pb-5">
        <h2 className="font-display text-2xl font-semibold text-slate-900">
          Check Client Ownership
        </h2>
        <p className="mt-1.5 text-sm text-slate-600">
          Validate a prospective buyer’s 10-digit phone number against the central registry before
          registration. Records marked <span className="font-medium text-slate-800">Dead Lead</span>{' '}
          are excluded from duplicate matching.
        </p>
        {user.role !== 'admin' && (
          <p className="mt-2 font-mono text-xs text-slate-500">
            Rate limit: {settings.searchLimitPerMinute} checks per minute
            {result?.searchLimitPerMinute != null
              ? ` · Used this minute: ${result.searchesUsedInMinute}/${result.searchLimitPerMinute}`
              : ''}
          </p>
        )}
      </div>

      <form
        onSubmit={handleCheck}
        className="rounded-lg border border-slate-200 bg-white p-6"
      >
        <label className="block text-xs font-medium text-slate-700">
          Prospective Client Phone Number
        </label>
        <div className="mt-2 flex flex-col gap-3 sm:flex-row">
          <input
            type="tel"
            required
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="e.g. 9876543210 or +91 98765 43210"
            className="flex-1 rounded-md border border-slate-300 bg-white px-4 py-2.5 font-mono text-base text-slate-900 focus:border-[#0F766E] focus:outline-none"
          />
          <button
            type="submit"
            disabled={checking}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-[#0F766E] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#115E59] disabled:opacity-60 whitespace-nowrap"
          >
            <FileSearch className="h-4 w-4" />
            {checking ? 'Checking...' : 'Check Registry'}
          </button>
        </div>
        <p className="mt-2.5 text-xs text-slate-500">
          Every check is normalized and logged in the search log and system audit history.
        </p>
      </form>



      {result && result.available && (
        <div className="rounded-lg border border-emerald-200 bg-white p-6">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#15803D]" />
            <div className="min-w-0 flex-1">
              <h3 className="text-base font-semibold text-slate-900">
                Available for Registration
              </h3>
              <p className="mt-1 text-sm text-slate-600">{result.message}</p>
              <p className="mt-2 font-mono text-xs text-slate-500">
                Normalized phone: {result.normalizedPhone}
              </p>
              {user.role !== 'admin' && (
                <button
                  type="button"
                  onClick={() => onProceedToRegister(result.normalizedPhone)}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-[#0F766E] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#115E59]"
                >
                  <UserPlus className="h-4 w-4" />
                  Proceed to Register Client
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {result && !result.available && result.existing && (
        <div className="rounded-lg border border-amber-200 bg-white p-6">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#B45309]" />
            <div className="min-w-0 flex-1">
              <h3 className="text-base font-semibold text-slate-900">
                Already Registered — Registration Blocked
              </h3>
              <p className="mt-1 text-sm text-slate-600">{result.message}</p>

              <dl className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-slate-500">Record Number</dt>
                  <dd className="mt-0.5 font-mono font-medium text-slate-900">
                    {result.existing.recordNumber}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Registered Phone</dt>
                  <dd className="mt-0.5 font-mono font-medium text-slate-900">
                    {result.existing.normalizedPhone}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Current Owner</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {result.existing.ownerName} · {result.existing.source}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Status</dt>
                  <dd className="mt-0.5">
                    <StatusText value={result.existing.status} />
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Registration Date</dt>
                  <dd className="mt-0.5 font-mono text-xs text-slate-800">
                    {formatDate(result.existing.registeredAt)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Ownership Expiry</dt>
                  <dd className="mt-0.5 font-mono text-xs text-slate-800">
                    {formatDate(result.existing.ownershipExpiryDate)}
                  </dd>
                </div>
              </dl>

              {result.existing.isOwnedByCurrentUser ? (
                <p className="mt-4 text-xs font-medium text-[#15803D]">
                  This client is already registered under your ownership.
                </p>
              ) : (
                user.role !== 'admin' && (
                  <button
                    type="button"
                    onClick={() => setDisputeOpen(true)}
                    className="mt-5 inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 transition-colors hover:bg-slate-50"
                  >
                    <Scale className="h-4 w-4" />
                    Raise Ownership Dispute
                  </button>
                )
              )}
            </div>
          </div>
        </div>
      )}

      <Modal
        open={disputeOpen}
        title="Raise Ownership Dispute"
        subtitle={
          result?.existing
            ? `Claiming ownership of ${result.existing.recordNumber} (currently held by ${result.existing.ownerName})`
            : undefined
        }
        onClose={() => setDisputeOpen(false)}
      >
        <form onSubmit={handleRaiseDispute} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Reason / Claim Statement (required)
            </label>
            <textarea
              required
              rows={4}
              value={disputeNote}
              onChange={(e) => setDisputeNote(e.target.value)}
              placeholder="Explain when and how you introduced this prospective buyer."
              className="mt-1.5 w-full rounded-md border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Supporting Evidence Reference (optional)
            </label>
            <textarea
              rows={2}
              value={disputeEvidence}
              onChange={(e) => setDisputeEvidence(e.target.value)}
              placeholder="e.g. Call log date, WhatsApp timestamp, site gate pass number"
              className="mt-1.5 w-full rounded-md border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setDisputeOpen(false)}
              className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={disputeSubmitting}
              className="rounded-md bg-[#0F766E] px-4 py-2 text-sm font-medium text-white hover:bg-[#115E59] disabled:opacity-60"
            >
              {disputeSubmitting ? 'Submitting...' : 'Submit Dispute'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
