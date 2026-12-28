import React, { useEffect, useRef, useState } from 'react';
import { Scale, ShieldAlert, Sparkles, UserPlus } from 'lucide-react';
import { toast } from 'react-toastify';
import { api, ApiError } from '../api';
import {
  PIPELINE_STAGES,
  PROPERTY_TYPES,
  type ClientOwnershipSummary,
  type ClientRecord,
  type ProjectRecord,
  type PublicUser,
  type RegistrySettings,
} from '../types';
import { formatDate, Modal } from './SharedUI';

const CELEBRATE_SPARKLES: Array<{
  id: number;
  x: string;
  y: string;
  size: number;
  scale: number;
  rotate: string;
  delay: number;
  color: string;
  kind: 'star' | 'dot';
  left: string;
  top: string;
}> = [
  { id: 1, x: '-56px', y: '-42px', size: 14, scale: 1.15, rotate: '125deg', delay: 0, color: '#0F766E', kind: 'star', left: '14%', top: '28%' },
  { id: 2, x: '-34px', y: '-54px', size: 11, scale: 1.05, rotate: '-95deg', delay: 25, color: '#14B8A6', kind: 'star', left: '28%', top: '18%' },
  { id: 3, x: '-16px', y: '-60px', size: 7, scale: 1, rotate: '60deg', delay: 45, color: '#0EA5E9', kind: 'dot', left: '40%', top: '12%' },
  { id: 4, x: '2px', y: '-62px', size: 15, scale: 1.2, rotate: '140deg', delay: 10, color: '#10B981', kind: 'star', left: '52%', top: '10%' },
  { id: 5, x: '22px', y: '-56px', size: 10, scale: 1.05, rotate: '-115deg', delay: 30, color: '#F43F5E', kind: 'star', left: '64%', top: '14%' },
  { id: 6, x: '40px', y: '-48px', size: 7, scale: 1, rotate: '45deg', delay: 20, color: '#38BDF8', kind: 'dot', left: '76%', top: '20%' },
  { id: 7, x: '54px', y: '-38px', size: 13, scale: 1.1, rotate: '130deg', delay: 35, color: '#0F766E', kind: 'star', left: '88%', top: '30%' },
  { id: 8, x: '-58px', y: '20px', size: 7, scale: 1, rotate: '-70deg', delay: 30, color: '#F43F5E', kind: 'dot', left: '10%', top: '70%' },
  { id: 9, x: '-32px', y: '44px', size: 12, scale: 1.05, rotate: '100deg', delay: 15, color: '#10B981', kind: 'star', left: '24%', top: '82%' },
  { id: 10, x: '-8px', y: '48px', size: 7, scale: 0.95, rotate: '-85deg', delay: 40, color: '#0EA5E9', kind: 'dot', left: '42%', top: '88%' },
  { id: 11, x: '18px', y: '48px', size: 12, scale: 1.1, rotate: '90deg', delay: 5, color: '#14B8A6', kind: 'star', left: '60%', top: '86%' },
  { id: 12, x: '38px', y: '40px', size: 7, scale: 1, rotate: '-60deg', delay: 30, color: '#10B981', kind: 'dot', left: '76%', top: '82%' },
  { id: 13, x: '56px', y: '22px', size: 12, scale: 1.05, rotate: '115deg', delay: 20, color: '#0EA5E9', kind: 'star', left: '90%', top: '68%' },
  { id: 14, x: '0px', y: '52px', size: 11, scale: 1, rotate: '-135deg', delay: 25, color: '#F43F5E', kind: 'star', left: '50%', top: '90%' },
];

interface RegisterClientViewProps {
  user: PublicUser;
  settings: RegistrySettings;
  prefillPhone?: string;
  onRegistered: (client: ClientRecord) => void;
  onDisputeCreated?: () => void;
}

export function RegisterClientView({
  user,
  settings,
  prefillPhone = '',
  onRegistered,
  onDisputeCreated,
}: RegisterClientViewProps) {
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [name, setName] = useState('');
  const [countryCode, setCountryCode] = useState('+91');
  const [phone, setPhone] = useState(prefillPhone);
  const [altCountryCode, setAltCountryCode] = useState('+91');
  const [altPhone, setAltPhone] = useState('');
  const [email, setEmail] = useState('');
  const [city, setCity] = useState('');
  const [visitDate, setVisitDate] = useState(new Date().toISOString().slice(0, 10));
  const [visitTime, setVisitTime] = useState('11:00');
  const [budgetRange, setBudgetRange] = useState('');
  const [propertyType, setPropertyType] = useState('');
  const [leadSource, setLeadSource] = useState(
    user.role === 'agent' ? 'Direct Walk-in' : 'Broker Referral'
  );
  const [projectId, setProjectId] = useState('');
  const [propertyInterest, setPropertyInterest] = useState('');
  const [pipelineStage, setPipelineStage] = useState('Lead');
  const [nextFollowUpDate, setNextFollowUpDate] = useState('');
  const [tags, setTags] = useState('');
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [duplicateExisting, setDuplicateExisting] = useState<ClientOwnershipSummary | null>(null);
  const [duplicateAttemptId, setDuplicateAttemptId] = useState<string | null>(null);
  const [openDisputeNumber, setOpenDisputeNumber] = useState<string | null>(null);
  const [celebrateBurst, setCelebrateBurst] = useState(false);
  const [celebrateKey, setCelebrateKey] = useState(0);
  const celebrateTimerRef = useRef<number | null>(null);

  // Create Dispute modal state (opened from duplicate alert banner)
  const [disputeModalOpen, setDisputeModalOpen] = useState(false);
  const [disputeNote, setDisputeNote] = useState('');
  const [disputeSubmitting, setDisputeSubmitting] = useState(false);

  useEffect(() => {
    return () => {
      if (celebrateTimerRef.current !== null) {
        window.clearTimeout(celebrateTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setPhone(prefillPhone);
  }, [prefillPhone]);

  useEffect(() => {
    api
      .listProjects()
      .then((res) => setProjects(res.projects))
      .catch(() => {});
  }, []);

  if (user.role === 'admin') {
    return (
      <div className="mx-auto max-w-2xl rounded-lg border border-slate-200 bg-white p-8">
        <h2 className="font-display text-xl font-semibold text-slate-900">
          Registration Restricted to Agents & Brokers
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          Administrators govern existing records, ownership transfers, disputes, and approvals, and
          cannot register prospective clients directly through the agent/broker registration flow.
        </p>
      </div>
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setDuplicateExisting(null);
    setDuplicateAttemptId(null);
    setOpenDisputeNumber(null);
    setSubmitting(true);
    try {
      const res = await api.registerClient({
        name: name.trim(),
        countryCode: countryCode.trim() || '+91',
        phone: phone.trim(),
        altCountryCode: altCountryCode.trim() || '+91',
        altPhone: altPhone.trim() || undefined,
        email: email.trim() || undefined,
        city: city.trim(),
        visitDate,
        visitTime,
        budgetRange: budgetRange.trim() || undefined,
        propertyType: propertyType || undefined,
        leadSource: leadSource.trim() || undefined,
        projectId: projectId || undefined,
        propertyInterest: propertyInterest.trim() || undefined,
        pipelineStage,
        nextFollowUpDate: nextFollowUpDate || undefined,
        tags: tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        notes: notes.trim() || undefined,
      });
      toast.success(
        <div>
          <p className="font-semibold text-[#15803D]">
            Hooray! Client Registered — {res.client.recordNumber}
          </p>
          <p className="mt-1 text-slate-700">
            {res.client.name} ({res.client.normalizedPhone}) is now owned by {res.client.ownerName}{' '}
            until {formatDate(res.client.ownershipExpiryDate)}.
          </p>
        </div>,
        { autoClose: 8000 }
      );
      if (celebrateTimerRef.current !== null) {
        window.clearTimeout(celebrateTimerRef.current);
      }
      setCelebrateKey((k) => k + 1);
      setCelebrateBurst(true);
      celebrateTimerRef.current = window.setTimeout(() => {
        setCelebrateBurst(false);
      }, 1900);
      setName('');
      setPhone('');
      setAltPhone('');
      setEmail('');
      setCity('');
      setBudgetRange('');
      setPropertyInterest('');
      setNotes('');
      setTags('');
      onRegistered(res.client);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 409 && err.data.existing) {
          // Kept on the page because it carries the Create Dispute action.
          setError(err.message);
          toast.warning(err.message);
          setDuplicateExisting(err.data.existing as ClientOwnershipSummary);
          setDuplicateAttemptId(
            typeof err.data.duplicateAttemptId === 'string' ? err.data.duplicateAttemptId : null
          );
          setOpenDisputeNumber(
            typeof err.data.openDisputeNumber === 'string' ? err.data.openDisputeNumber : null
          );
        } else {
          toast.error(err.message);
        }
      } else {
        toast.error('Unable to register client.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateDispute(e: React.FormEvent) {
    e.preventDefault();
    if (!duplicateExisting) return;
    setDisputeSubmitting(true);
    try {
      const res = await api.createDispute({
        clientId: duplicateExisting.clientId,
        duplicateAttemptId: duplicateAttemptId || undefined,
        note: disputeNote.trim(),
      });
      setOpenDisputeNumber(res.dispute.disputeNumber);
      setDisputeModalOpen(false);
      setDisputeNote('');
      toast.success(
        `Dispute ${res.dispute.disputeNumber} submitted to the administrator and linked to this duplicate attempt.`
      );
      onDisputeCreated?.();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Unable to submit dispute.');
    } finally {
      setDisputeSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="border-b border-slate-200 pb-5">
        <h2 className="font-display text-2xl font-semibold text-slate-900">
          Register New Client
        </h2>
        <p className="mt-1.5 text-sm text-slate-600">
          Classifies automatically as{' '}
          <span className="font-semibold text-slate-900">
            {user.role === 'agent' ? 'Direct' : 'Broker'}
          </span>
          . Ownership is granted for{' '}
          <span className="font-mono font-medium text-slate-900">
            {settings.ownershipValidityDays} days
          </span>{' '}
          upon passing a live duplicate phone check.
        </p>
      </div>



      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-5 text-sm text-[#B91C1C]"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 min-w-0">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
              <div className="min-w-0">
                <p className="font-medium">{error}</p>
                {duplicateExisting && (
                  <p className="mt-1.5 text-xs text-slate-700">
                    Existing record{' '}
                    <span className="font-mono">{duplicateExisting.recordNumber}</span> is owned by{' '}
                    <span className="font-semibold">{duplicateExisting.ownerName}</span> (
                    {duplicateExisting.source}, registered{' '}
                    {formatDate(duplicateExisting.registeredAt)}). This duplicate attempt has been
                    logged and the owner notified.
                  </p>
                )}
              </div>
            </div>

            {duplicateExisting && !duplicateExisting.isOwnedByCurrentUser && (
              <div className="shrink-0 sm:pl-4">
                {openDisputeNumber ? (
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 whitespace-nowrap">
                    <Scale className="h-3.5 w-3.5 text-[#0F766E]" />
                    Dispute Open · <span className="font-mono">{openDisputeNumber}</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setDisputeModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md border border-red-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#B91C1C] transition-colors hover:border-[#B91C1C] hover:bg-red-100 whitespace-nowrap"
                  >
                    <Scale className="h-3.5 w-3.5" />
                    Create Dispute
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="space-y-7 rounded-xl border border-slate-200 bg-white p-6 shadow-[0_6px_24px_rgba(15,23,42,0.07)] lg:p-8"
      >
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            01. Required Client & Visit Information
          </h3>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <label className="block text-xs font-medium text-slate-700">
                Client Full Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Rohan Sharma"
                className="mt-1.5 w-full rounded-md border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">City *</label>
              <input
                type="text"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="e.g. Gurugram"
                className="mt-1.5 w-full rounded-md border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700">Code</label>
                <input
                  type="text"
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value)}
                  className="mt-1.5 w-full rounded-md border border-slate-300 px-2.5 py-2 font-mono text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-700">
                  Phone (10 digits) *
                </label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="9876543210"
                  className="mt-1.5 w-full rounded-md border border-slate-300 px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Visit Date *</label>
              <input
                type="date"
                required
                value={visitDate}
                onChange={(e) => setVisitDate(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-slate-300 px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Visit Time *</label>
              <input
                type="time"
                required
                value={visitTime}
                onChange={(e) => setVisitTime(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-slate-300 px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none"
              />
            </div>
          </div>
        </div>

        <div className="border-t border-slate-100 pt-6">
          <h3 className="text-sm font-semibold text-slate-900">
            02. Additional Contact & Property Requirements
          </h3>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">Email Address</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="client@example.com"
                className="mt-1.5 w-full rounded-md border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700">Code</label>
                <input
                  type="text"
                  value={altCountryCode}
                  onChange={(e) => setAltCountryCode(e.target.value)}
                  className="mt-1.5 w-full rounded-md border border-slate-300 px-2.5 py-2 font-mono text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-700">Alternate Phone</label>
                <input
                  type="tel"
                  value={altPhone}
                  onChange={(e) => setAltPhone(e.target.value)}
                  className="mt-1.5 w-full rounded-md border border-slate-300 px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Budget Range</label>
              <input
                type="text"
                value={budgetRange}
                onChange={(e) => setBudgetRange(e.target.value)}
                placeholder="e.g. ₹2.0 Cr – ₹2.8 Cr"
                className="mt-1.5 w-full rounded-md border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Property Type</label>
              <select
                value={propertyType}
                onChange={(e) => setPropertyType(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none"
              >
                <option value="">Select type</option>
                {PROPERTY_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Linked Project</label>
              <select
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none"
              >
                <option value="">None selected</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.city})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Lead Source</label>
              <input
                type="text"
                value={leadSource}
                onChange={(e) => setLeadSource(e.target.value)}
                placeholder="Walk-in, Referral, Digital..."
                className="mt-1.5 w-full rounded-md border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Initial Pipeline Stage
              </label>
              <select
                value={pipelineStage}
                onChange={(e) => setPipelineStage(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none"
              >
                {PIPELINE_STAGES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Next Follow-up Date
              </label>
              <input
                type="date"
                value={nextFollowUpDate}
                onChange={(e) => setNextFollowUpDate(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-slate-300 px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Tags (comma-separated)
              </label>
              <input
                type="text"
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="NRI, 4 BHK, Urgent"
                className="mt-1.5 w-full rounded-md border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-xs font-medium text-slate-700">
                Property / Interest Description
              </label>
              <input
                type="text"
                value={propertyInterest}
                onChange={(e) => setPropertyInterest(e.target.value)}
                placeholder="Preferred tower, facing, floor, plot size..."
                className="mt-1.5 w-full rounded-md border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-xs font-medium text-slate-700">Notes</label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Additional visit remarks or buyer context..."
                className="mt-1.5 w-full rounded-md border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none"
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-5">
          <div className="relative">
            {celebrateBurst && (
              <div
                key={celebrateKey}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 overflow-visible"
              >
                {CELEBRATE_SPARKLES.map((p) => (
                  <span
                    key={p.id}
                    style={
                      {
                        left: p.left,
                        top: p.top,
                        color: p.color,
                        animationDelay: `${p.delay}ms`,
                        '--sx': p.x,
                        '--sy': p.y,
                        '--ss': p.scale,
                        '--sr': p.rotate,
                      } as React.CSSProperties
                    }
                    className="animate-sparkle-blast absolute"
                  >
                    {p.kind === 'star' ? (
                      <svg
                        width={p.size}
                        height={p.size}
                        viewBox="0 0 24 24"
                        fill="currentColor"
                      >
                        <path d="M12 1L14.8 9.2L23 12L14.8 14.8L12 23L9.2 14.8L1 12L9.2 9.2L12 1Z" />
                      </svg>
                    ) : (
                      <span
                        style={{ width: p.size, height: p.size }}
                        className="block rounded-full bg-current"
                      />
                    )}
                  </span>
                ))}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className={`relative z-10 inline-flex items-center gap-2 rounded-md px-5 py-2.5 text-sm font-medium text-white transition-colors ${
                celebrateBurst
                  ? 'animate-signin-pop bg-[#15803D]'
                  : 'bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60'
              }`}
            >
              {celebrateBurst ? (
                <>
                  <Sparkles className="h-4 w-4" />
                  Hooray! Registered
                </>
              ) : (
                <>
                  <UserPlus className="h-4 w-4" />
                  {submitting ? 'Registering Client...' : 'Register Client'}
                </>
              )}
            </button>
          </div>
        </div>
      </form>

      <Modal
        open={disputeModalOpen && Boolean(duplicateExisting)}
        title="Create Ownership Dispute"
        subtitle={
          duplicateExisting
            ? 'Escalate duplicate claim directly to the administrator.'
            : undefined
        }
        onClose={() => {
          if (!disputeSubmitting) setDisputeModalOpen(false);
        }}
      >
        {duplicateExisting && (
          <form onSubmit={handleCreateDispute} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Client Full Name
                </label>
                <input
                  type="text"
                  readOnly
                  value={duplicateExisting.clientName || name}
                  className="mt-1.5 w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-900 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Phone Number</label>
                <input
                  type="text"
                  readOnly
                  value={duplicateExisting.normalizedPhone}
                  className="mt-1.5 w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm font-medium text-slate-900 focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700">
                  Previously Registered By
                </label>
                <input
                  type="text"
                  readOnly
                  value={`${duplicateExisting.ownerName} (${duplicateExisting.source})`}
                  className="mt-1.5 w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-900 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Dispute Reason / Note *
              </label>
              <textarea
                required
                rows={4}
                value={disputeNote}
                onChange={(e) => setDisputeNote(e.target.value)}
                placeholder="Write the reason why you are raising a dispute for this client..."
                className="mt-1.5 w-full rounded-md border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={disputeSubmitting}
                onClick={() => setDisputeModalOpen(false)}
                className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={disputeSubmitting || !disputeNote.trim()}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#0F766E] px-4 py-2 text-sm font-medium text-white hover:bg-[#115E59] disabled:opacity-50"
              >
                <Scale className="h-4 w-4" />
                {disputeSubmitting ? 'Submitting...' : 'Submit Dispute'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
