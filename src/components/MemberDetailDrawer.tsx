import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileCheck2,
  KeyRound,
  Mail,
  MapPin,
  Phone,
  Search,
  ShieldCheck,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { api, ApiError } from '../api';
import type {
  AuditLogRecord,
  ClientRecord,
  DisputeRecord,
  DuplicateAttemptRecord,
  KycStatus,
  PublicUser,
  SearchLogRecord,
} from '../types';
import { formatCurrencyINR, formatDate, formatDateTime, StatusText } from './SharedUI';

type DrawerTab = 'overview' | 'clients' | 'activity';

interface MemberDetailDrawerProps {
  user: PublicUser | null;
  currentUser: PublicUser;
  onClose: () => void;
  onOpenClient?: (clientId: string) => void;
  onResetPassword: (user: PublicUser) => void;
  onToggleStatus: (user: PublicUser) => void;
  onKycUpdated: (updated: PublicUser) => void;
}

const ROLE_META: Record<
  PublicUser['role'],
  { label: string; dot: string; accent: string; badgeBg: string; badgeText: string }
> = {
  admin: {
    label: 'Administrator',
    dot: 'bg-indigo-500',
    accent: 'border-t-indigo-500',
    badgeBg: 'bg-indigo-50',
    badgeText: 'text-indigo-700',
  },
  agent: {
    label: 'Company Agent',
    dot: 'bg-sky-500',
    accent: 'border-t-sky-500',
    badgeBg: 'bg-sky-50',
    badgeText: 'text-sky-700',
  },
  broker: {
    label: 'External Broker',
    dot: 'bg-teal-500',
    accent: 'border-t-teal-500',
    badgeBg: 'bg-teal-50',
    badgeText: 'text-teal-700',
  },
};

export function MemberDetailDrawer({
  user,
  currentUser,
  onClose,
  onOpenClient,
  onResetPassword,
  onToggleStatus,
  onKycUpdated,
}: MemberDetailDrawerProps) {
  const [tab, setTab] = useState<DrawerTab>('overview');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [disputes, setDisputes] = useState<DisputeRecord[]>([]);
  const [duplicates, setDuplicates] = useState<DuplicateAttemptRecord[]>([]);
  const [searchLogs, setSearchLogs] = useState<SearchLogRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);

  const [clientSearch, setClientSearch] = useState('');
  const [clientStatusFilter, setClientStatusFilter] = useState('all');

  // Inline KYC review controls
  const [kycMode, setKycMode] = useState<KycStatus | null>(null);
  const [kycReason, setKycReason] = useState('');
  const [kycSaving, setKycSaving] = useState(false);

  const loadMemberRecords = useCallback(async (targetId: string) => {
    setLoading(true);
    setError('');
    try {
      const [clientsRes, disputesRes, dupRes, searchRes, auditRes] = await Promise.all([
        api.listClients({ ownerId: targetId }),
        api.listDisputes(),
        api.listDuplicateAttempts(true),
        api.listSearchLogs(),
        api.listAuditLogs(),
      ]);

      setClients(clientsRes.clients);
      setDisputes(
        disputesRes.disputes.filter(
          (d) =>
            d.currentOwnerId === targetId ||
            d.claimantId === targetId ||
            d.createdById === targetId
        )
      );
      setDuplicates(
        dupRes.attempts.filter(
          (a) => a.attemptingUserId === targetId || a.existingOwnerId === targetId
        )
      );
      setSearchLogs(searchRes.logs.filter((l) => l.userId === targetId).slice(0, 40));
      setAuditLogs(
        auditRes.logs
          .filter((a) => a.actorId === targetId || a.entityId === targetId)
          .slice(0, 40)
      );
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Unable to load member records.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    setTab('overview');
    setClientSearch('');
    setClientStatusFilter('all');
    setKycMode(null);
    setKycReason('');
    loadMemberRecords(user.id);
  }, [user?.id, loadMemberRecords]);

  // Body scroll lock & Escape handler (matches ClientDetailDrawer / Modal)
  useEffect(() => {
    if (!user) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [user, onClose]);

  const stats = useMemo(() => {
    const totalClients = clients.length;
    const activeCount = clients.filter((c) => c.status === 'Active').length;
    const convertedCount = clients.filter(
      (c) => c.status === 'Converted' || c.pipelineStage === 'Booked' || c.pipelineStage === 'Sold'
    ).length;
    const bookingValue = clients.reduce((sum, c) => sum + (c.bookingValue || 0), 0);
    const activeDuplicates = duplicates.filter((d) => !d.cleared).length;
    const openDisputes = disputes.filter(
      (d) => d.status !== 'Resolved' && d.status !== 'Rejected'
    ).length;
    return {
      totalClients,
      activeCount,
      convertedCount,
      bookingValue,
      activeDuplicates,
      openDisputes,
    };
  }, [clients, disputes, duplicates]);

  const filteredClients = useMemo(() => {
    return clients.filter((c) => {
      if (clientStatusFilter !== 'all' && c.status !== clientStatusFilter) return false;
      if (clientSearch.trim()) {
        const q = clientSearch.toLowerCase();
        return (
          c.name.toLowerCase().includes(q) ||
          c.recordNumber.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          (c.projectName || '').toLowerCase().includes(q) ||
          (c.city || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [clients, clientSearch, clientStatusFilter]);

  async function handleKycSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !kycMode) return;
    if (kycMode === 'Rejected' && !kycReason.trim()) {
      toast.error('Please enter a reason when rejecting KYC.');
      return;
    }
    setKycSaving(true);
    try {
      const res = await api.reviewKyc(
        user.id,
        kycMode,
        kycReason.trim() || (kycMode === 'Verified' ? 'Verified by admin' : '')
      );
      toast.success(`KYC status updated to ${kycMode}.`);
      setKycMode(null);
      setKycReason('');
      onKycUpdated(res.user);
      loadMemberRecords(user.id);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to update KYC status.');
    } finally {
      setKycSaving(false);
    }
  }

  if (!user || typeof document === 'undefined') return null;

  const roleMeta = ROLE_META[user.role];
  const activityCount = disputes.length + duplicates.length + searchLogs.length + auditLogs.length;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/45 backdrop-blur-[1px] overscroll-contain animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label={`${user.name} details`}
      onClick={onClose}
    >
      <div
        className={`flex h-[100dvh] w-full max-w-3xl flex-col border-l border-slate-200 border-t-[3px] ${roleMeta.accent} bg-white shadow-2xl animate-drawer-enter`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Pinned Header */}
        <div className="shrink-0 border-b border-slate-200 px-6 py-4">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                  <span className={`h-2 w-2 rounded-full ${roleMeta.dot}`} />
                  {roleMeta.label}
                </span>
                <span>·</span>
                <span className="font-mono text-slate-600">{user.loginId}</span>
                <span>·</span>
                <StatusText value={user.isActive ? 'Active' : 'Disabled'} />
                <span>·</span>
                <span>
                  KYC: <StatusText value={user.kycStatus} />
                </span>
              </div>
              <h3 className="mt-1.5 truncate font-display text-xl font-semibold text-slate-900">
                {user.name}
              </h3>
              <p className="mt-0.5 truncate text-xs text-slate-500">
                {user.company || 'No firm listed'}
                {user.phone ? ` · ${user.phone}` : ''}
                {user.email ? ` · ${user.email}` : ''}
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close member details"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Action Bar */}
          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onResetPassword(user)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
            >
              <KeyRound className="h-3.5 w-3.5 text-slate-500" />
              Reset Password
            </button>
            <button
              type="button"
              disabled={user.id === currentUser.id}
              onClick={() => onToggleStatus(user)}
              className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                user.isActive
                  ? 'border-rose-200 bg-rose-50/70 text-rose-700 hover:bg-rose-100/80'
                  : 'border-emerald-200 bg-emerald-50/70 text-emerald-700 hover:bg-emerald-100/80'
              }`}
            >
              {user.isActive ? (
                <>
                  <XCircle className="h-3.5 w-3.5" />
                  Disable Account
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Enable Account
                </>
              )}
            </button>
            <span className="ml-auto font-mono text-[11px] text-slate-400">
              Joined {formatDate(user.createdAt)}
            </span>
          </div>
        </div>

        {/* Pinned Tab Navigation */}
        <div className="flex shrink-0 items-center gap-1 border-b border-slate-200 bg-slate-50/70 px-6 py-2">
          {(
            [
              { id: 'overview', label: 'Overview & KYC' },
              { id: 'clients', label: `Clients (${clients.length})` },
              { id: 'activity', label: `Disputes & Logs (${activityCount})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-all duration-150 ${
                tab === t.id
                  ? 'border border-[#0F766E] bg-white text-slate-900 shadow-xs'
                  : 'border border-transparent text-slate-600 hover:bg-white/70 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Scrollable Body */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-5 space-y-5">
          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-rose-700">
              {error}
            </div>
          )}

          {/* Mini KPI Summary Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-slate-200/80 border-t-[3px] border-t-teal-500 bg-white p-3.5 shadow-2xs">
              <p className="text-[11px] font-medium text-teal-700">Owned Clients</p>
              <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-slate-900">
                {stats.totalClients}
              </p>
              <p className="text-[11px] text-slate-500">{stats.activeCount} active</p>
            </div>
            <div className="rounded-lg border border-slate-200/80 border-t-[3px] border-t-emerald-500 bg-white p-3.5 shadow-2xs">
              <p className="text-[11px] font-medium text-emerald-700">Booked / Sold</p>
              <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-slate-900">
                {stats.convertedCount}
              </p>
              <p className="text-[11px] text-slate-500">Converted leads</p>
            </div>
            <div className="rounded-lg border border-slate-200/80 border-t-[3px] border-t-indigo-500 bg-white p-3.5 shadow-2xs">
              <p className="text-[11px] font-medium text-indigo-700">Booking Value</p>
              <p className="mt-1 font-display text-xl font-semibold tabular-nums text-slate-900">
                {formatCurrencyINR(stats.bookingValue)}
              </p>
              <p className="text-[11px] text-slate-500">Total recorded</p>
            </div>
            <div className="rounded-lg border border-slate-200/80 border-t-[3px] border-t-amber-500 bg-white p-3.5 shadow-2xs">
              <p className="text-[11px] font-medium text-amber-700">Disputes / Dups</p>
              <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-slate-900">
                {disputes.length} / {duplicates.length}
              </p>
              <p className="text-[11px] text-slate-500">
                {stats.openDisputes} open · {stats.activeDuplicates} blocked
              </p>
            </div>
          </div>

          {loading && (
            <p className="text-xs text-slate-500">Loading complete records...</p>
          )}

          {/* TAB 1: OVERVIEW & KYC */}
          {tab === 'overview' && (
            <div className="space-y-5">
              {/* Profile Details Card */}
              <section className="rounded-lg border border-slate-200 bg-white">
                <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3">
                  <UserCheck className="h-4 w-4 text-teal-600" />
                  <h4 className="text-sm font-semibold text-slate-900">Account &amp; Contact Profile</h4>
                </div>
                <dl className="grid grid-cols-1 gap-x-6 gap-y-3.5 p-4 text-xs sm:grid-cols-2">
                  <div>
                    <dt className="text-slate-500">Full Name</dt>
                    <dd className="mt-0.5 font-medium text-slate-900">{user.name}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Login ID</dt>
                    <dd className="mt-0.5 font-mono font-medium text-slate-900">{user.loginId}</dd>
                  </div>
                  <div>
                    <dt className="flex items-center gap-1 text-slate-500">
                      <Building2 className="h-3.5 w-3.5" />
                      Firm / Company
                    </dt>
                    <dd className="mt-0.5 font-medium text-slate-900">{user.company || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Role</dt>
                    <dd className="mt-0.5 font-medium capitalize text-slate-900">{roleMeta.label}</dd>
                  </div>
                  <div>
                    <dt className="flex items-center gap-1 text-slate-500">
                      <Phone className="h-3.5 w-3.5" />
                      Phone Number
                    </dt>
                    <dd className="mt-0.5 font-mono text-slate-900">{user.phone || '—'}</dd>
                  </div>
                  <div>
                    <dt className="flex items-center gap-1 text-slate-500">
                      <Mail className="h-3.5 w-3.5" />
                      Email Address
                    </dt>
                    <dd className="mt-0.5 text-slate-900">{user.email || '—'}</dd>
                  </div>
                  <div>
                    <dt className="flex items-center gap-1 text-slate-500">
                      <Calendar className="h-3.5 w-3.5" />
                      Account Created
                    </dt>
                    <dd className="mt-0.5 font-mono text-slate-700">{formatDateTime(user.createdAt)}</dd>
                  </div>
                  <div>
                    <dt className="flex items-center gap-1 text-slate-500">
                      <Clock className="h-3.5 w-3.5" />
                      Last Updated
                    </dt>
                    <dd className="mt-0.5 font-mono text-slate-700">{formatDateTime(user.updatedAt)}</dd>
                  </div>
                </dl>
              </section>

              {/* KYC Verification Record */}
              <section className="rounded-lg border border-slate-200 bg-white">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-sky-600" />
                    <h4 className="text-sm font-semibold text-slate-900">KYC Verification Record</h4>
                    <span className="ml-1">
                      <StatusText value={user.kycStatus} />
                    </span>
                  </div>
                  {user.role !== 'admin' && (
                    <div className="flex items-center gap-2">
                      {user.kycStatus !== 'Verified' && (
                        <button
                          type="button"
                          onClick={() => {
                            setKycMode('Verified');
                            setKycReason('');
                          }}
                          className="rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
                        >
                          Approve KYC
                        </button>
                      )}
                      {user.kycStatus !== 'Rejected' && (
                        <button
                          type="button"
                          onClick={() => {
                            setKycMode('Rejected');
                            setKycReason('');
                          }}
                          className="rounded border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100"
                        >
                          Reject KYC
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {user.kycStatus === 'Rejected' && user.kycDetails?.rejectionReason && (
                  <div className="mx-4 mt-4 flex items-start gap-2 rounded-md border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                    <div>
                      <p className="font-semibold">Rejection Reason</p>
                      <p className="mt-0.5">{user.kycDetails.rejectionReason}</p>
                    </div>
                  </div>
                )}

                {kycMode && (
                  <form
                    onSubmit={handleKycSubmit}
                    className="mx-4 mt-4 space-y-2.5 rounded-md border border-slate-200 bg-slate-50 p-3.5"
                  >
                    <p className="text-xs font-semibold text-slate-900">
                      {kycMode === 'Verified' ? 'Approve & Verify KYC' : 'Reject KYC Submission'}
                    </p>
                    <textarea
                      rows={2}
                      required={kycMode === 'Rejected'}
                      value={kycReason}
                      onChange={(e) => setKycReason(e.target.value)}
                      placeholder={
                        kycMode === 'Rejected'
                          ? 'Reason for rejection (visible in audit history)...'
                          : 'Optional verification note...'
                      }
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs focus:border-[#0F766E] focus:outline-none"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setKycMode(null);
                          setKycReason('');
                        }}
                        className="rounded border border-slate-300 bg-white px-3 py-1 text-xs text-slate-700 hover:bg-slate-100"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={kycSaving}
                        className={`rounded px-3 py-1 text-xs font-medium text-white disabled:opacity-50 ${
                          kycMode === 'Verified'
                            ? 'bg-emerald-600 hover:bg-emerald-700'
                            : 'bg-rose-600 hover:bg-rose-700'
                        }`}
                      >
                        {kycSaving ? 'Saving...' : `Confirm ${kycMode}`}
                      </button>
                    </div>
                  </form>
                )}

                <dl className="grid grid-cols-1 gap-x-6 gap-y-3.5 p-4 text-xs sm:grid-cols-2">
                  <div>
                    <dt className="text-slate-500">RERA Number</dt>
                    <dd className="mt-0.5 font-mono text-slate-900">
                      {user.kycDetails?.reraNumber || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">PAN Number</dt>
                    <dd className="mt-0.5 font-mono text-slate-900">
                      {user.kycDetails?.pan || '—'}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="flex items-center gap-1 text-slate-500">
                      <MapPin className="h-3.5 w-3.5" />
                      Registered Address
                    </dt>
                    <dd className="mt-0.5 text-slate-900">
                      {user.kycDetails?.address || '—'}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-slate-500">Bank / Payout Details</dt>
                    <dd className="mt-0.5 font-mono text-slate-900">
                      {user.kycDetails?.bankDetails || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Submitted At</dt>
                    <dd className="mt-0.5 font-mono text-slate-700">
                      {user.kycDetails?.submittedAt ? formatDateTime(user.kycDetails.submittedAt) : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Last Reviewed</dt>
                    <dd className="mt-0.5 font-mono text-slate-700">
                      {user.kycDetails?.reviewedAt
                        ? `${formatDateTime(user.kycDetails.reviewedAt)}${
                            user.kycDetails.reviewedBy ? ` by ${user.kycDetails.reviewedBy}` : ''
                          }`
                        : '—'}
                    </dd>
                  </div>
                </dl>

                {/* KYC History */}
                {user.kycDetails?.history?.length > 0 && (
                  <div className="border-t border-slate-100 px-4 py-3.5">
                    <h5 className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                      <FileCheck2 className="h-3.5 w-3.5 text-slate-400" />
                      KYC Review Trail
                    </h5>
                    <ul className="mt-2.5 space-y-2">
                      {user.kycDetails.history.map((h) => (
                        <li
                          key={h.id}
                          className="flex flex-wrap items-baseline justify-between gap-2 border-l-2 border-slate-200 pl-3 text-xs"
                        >
                          <div>
                            <StatusText value={h.status} />
                            <span className="ml-2 text-slate-600">by {h.actorName}</span>
                            {h.reason && <p className="mt-0.5 text-slate-500">{h.reason}</p>}
                          </div>
                          <span className="font-mono text-[11px] text-slate-400">
                            {formatDateTime(h.timestamp)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB 2: CLIENTS */}
          {tab === 'clients' && (
            <div className="space-y-4">
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="search"
                    value={clientSearch}
                    onChange={(e) => setClientSearch(e.target.value)}
                    placeholder="Filter by client name, EMP ID, phone, or project..."
                    className="w-full rounded-md border border-slate-300 bg-white py-2 pl-8 pr-3 text-xs focus:border-[#0F766E] focus:outline-none"
                  />
                </div>
                <select
                  value={clientStatusFilter}
                  onChange={(e) => setClientStatusFilter(e.target.value)}
                  className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="all">All Statuses</option>
                  <option value="Active">Active</option>
                  <option value="Converted">Converted</option>
                  <option value="Cold Lead">Cold Lead</option>
                  <option value="Inactive">Inactive</option>
                  <option value="Dead Lead">Dead Lead</option>
                  <option value="Expired">Expired</option>
                </select>
              </div>

              {filteredClients.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/60 px-6 py-10 text-center text-xs text-slate-500">
                  No client records match this view for {user.name}.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200 bg-white">
                  {filteredClients.map((c) => (
                    <div
                      key={c.id}
                      onClick={() => {
                        if (onOpenClient) {
                          onClose();
                          onOpenClient(c.id);
                        }
                      }}
                      className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs transition-colors ${
                        onOpenClient ? 'cursor-pointer hover:bg-teal-50/40' : ''
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] font-medium text-slate-500">
                            {c.recordNumber}
                          </span>
                          <span className="font-semibold text-slate-900">{c.name}</span>
                          <StatusText value={c.status} />
                        </div>
                        <p className="mt-1 truncate text-slate-500">
                          <span className="font-mono">{c.countryCode} {c.phone}</span>
                          {' · '}
                          <span>{c.projectName || c.city || '—'}</span>
                          {' · '}
                          <span className="text-slate-700">{c.pipelineStage}</span>
                        </p>
                      </div>
                      <div className="flex items-center gap-3 text-right">
                        <div>
                          <p className="font-mono font-medium text-slate-800">
                            {c.bookingValue > 0 ? formatCurrencyINR(c.bookingValue) : '—'}
                          </p>
                          <p className="font-mono text-[11px] text-slate-400">
                            Exp {formatDate(c.ownershipExpiryDate)}
                          </p>
                        </div>
                        {onOpenClient && (
                          <ChevronRight className="h-4 w-4 text-slate-400" />
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: DISPUTES & LOGS */}
          {tab === 'activity' && (
            <div className="space-y-5">
              {/* Disputes */}
              <section className="rounded-lg border border-slate-200 bg-white">
                <div className="border-b border-slate-100 px-4 py-3">
                  <h4 className="text-sm font-semibold text-slate-900">
                    Disputes ({disputes.length})
                  </h4>
                </div>
                {disputes.length === 0 ? (
                  <p className="px-4 py-5 text-xs text-slate-500">No disputes linked to this account.</p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {disputes.map((d) => {
                      const roleLabel =
                        d.claimantId === user.id
                          ? 'Claimant'
                          : d.currentOwnerId === user.id
                          ? 'Current Owner'
                          : 'Creator';
                      return (
                        <li key={d.id} className="px-4 py-3 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-medium text-slate-600">
                                {d.disputeNumber}
                              </span>
                              <span className="font-medium text-slate-900">{d.clientName}</span>
                              <StatusText value={d.status} />
                            </div>
                            <span className="font-mono text-[11px] text-slate-400">
                              {roleLabel} · {formatDate(d.createdAt)}
                            </span>
                          </div>
                          <p className="mt-1 text-slate-600">{d.note}</p>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              {/* Duplicate Attempts */}
              <section className="rounded-lg border border-slate-200 bg-white">
                <div className="border-b border-slate-100 px-4 py-3">
                  <h4 className="text-sm font-semibold text-slate-900">
                    Duplicate Attempts ({duplicates.length})
                  </h4>
                </div>
                {duplicates.length === 0 ? (
                  <p className="px-4 py-5 text-xs text-slate-500">No duplicate registration attempts recorded.</p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {duplicates.map((a) => (
                      <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs">
                        <div>
                          <span className="font-mono font-medium text-slate-900">{a.phone}</span>
                          <span className="mx-1.5 text-slate-300">·</span>
                          <span className="text-slate-600">
                            {a.attemptingUserId === user.id
                              ? `Attempted on ${a.existingClientName} (Owner: ${a.existingOwnerName})`
                              : `Attempted by ${a.attemptingUserName} on ${a.existingClientName}`}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-slate-400">
                          {a.cleared ? 'Cleared' : 'Blocked'} · {formatDateTime(a.timestamp)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Recent Audit & Search Logs */}
              <section className="rounded-lg border border-slate-200 bg-white">
                <div className="border-b border-slate-100 px-4 py-3">
                  <h4 className="text-sm font-semibold text-slate-900">
                    Audit Actions ({auditLogs.length})
                  </h4>
                </div>
                {auditLogs.length === 0 ? (
                  <p className="px-4 py-5 text-xs text-slate-500">No audit log events recorded.</p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {auditLogs.map((a) => (
                      <li key={a.id} className="px-4 py-2.5 text-xs">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="font-medium text-slate-900">{a.action}</span>
                          <span className="font-mono text-[11px] text-slate-400">
                            {formatDateTime(a.timestamp)}
                          </span>
                        </div>
                        <p className="mt-0.5 text-slate-600">{a.details}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="rounded-lg border border-slate-200 bg-white">
                <div className="border-b border-slate-100 px-4 py-3">
                  <h4 className="text-sm font-semibold text-slate-900">
                    Phone Check Searches ({searchLogs.length})
                  </h4>
                </div>
                {searchLogs.length === 0 ? (
                  <p className="px-4 py-5 text-xs text-slate-500">No phone check logs for this account.</p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {searchLogs.map((s) => (
                      <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-slate-900">{s.phone}</span>
                          <span className={s.found ? 'font-medium text-amber-700' : 'text-emerald-700'}>
                            {s.found
                              ? `Matched ${s.existingClientRecordNumber || 'existing client'}`
                              : 'Available'}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-slate-400">
                          {formatDateTime(s.timestamp)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
