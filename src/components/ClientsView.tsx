import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Download,
  Printer,
  Plus,
  Search,
  Send,
  Tag,
  X,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { api, ApiError } from '../api';
import {
  CLIENT_STATUSES,
  INTERACTION_TYPES,
  PIPELINE_STAGES,
  PROPERTY_TYPES,
  type ClientRecord,
  type ClientStatus,
  type InteractionType,
  type PipelineStage,
  type ProjectRecord,
  type PublicUser,
  type RegistrySettings,
} from '../types';
import {
  daysRemaining,
  downloadTextFile,
  EmptyState,
  formatCurrencyINR,
  formatDate,
  formatDateTime,
  StatusText,
} from './SharedUI';

interface ClientsViewProps {
  user: PublicUser;
  settings: RegistrySettings;
  selectedClientId: string | null;
  onSelectClient: (id: string | null) => void;
  onDataChanged: () => void;
  onNavigateRegister?: () => void;
  refreshSignal: number;
}

export function ClientsView({
  user,
  settings,
  selectedClientId,
  onSelectClient,
  onDataChanged,
  onNavigateRegister,
  refreshSignal,
}: ClientsViewProps) {
  const isAdmin = user.role === 'admin';
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [stageFilter, setStageFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');

  async function loadList() {
    setLoading(true);
    try {
      const res = await api.listClients({
        search: search || undefined,
        status: statusFilter,
        stage: stageFilter,
        source: sourceFilter,
      });
      setClients(res.clients);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load clients.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadList();
  }, [search, statusFilter, stageFilter, sourceFilter, refreshSignal]);

  useEffect(() => {
    api.listProjects().then((r) => setProjects(r.projects)).catch(() => {});
    if (isAdmin) {
      api.listUsers().then((r) => setUsers(r.users)).catch(() => {});
    }
  }, [isAdmin]);

  function handleExportCsv() {
    const header = [
      'Record',
      'Name',
      'Phone',
      'Email',
      'City',
      'Owner',
      'Source',
      'Project',
      'Stage',
      'Status',
      'BookingValue',
      'RegisteredAt',
      'ExpiryDate',
    ].join(',');
    const escape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = clients.map((c) =>
      [
        c.recordNumber,
        c.name,
        c.normalizedPhone,
        c.email || '',
        c.city,
        c.ownerName,
        c.source,
        c.projectName || '',
        c.pipelineStage,
        c.status,
        c.bookingValue,
        c.createdAt,
        c.ownershipExpiryDate,
      ]
        .map(escape)
        .join(',')
    );
    downloadTextFile(
      'emperium-clients.csv',
      [header, ...rows].join('\n'),
      'text/csv;charset=utf-8'
    );
    toast.success(`Exported ${clients.length} client(s) to CSV.`);
  }

  const activeClient = selectedClientId
    ? clients.find((c) => c.id === selectedClientId) || null
    : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end">
        <div>
          <h2 className="font-display text-2xl font-semibold text-slate-900">
            {isAdmin ? 'Central Client Registry' : 'My Registrations'}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {isAdmin
              ? 'View, filter, edit, transfer, and manage every client record with mandatory reason tracking.'
              : 'Clients currently registered under your ownership, including registration proof and follow-up logs.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={clients.length === 0}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          {!isAdmin && onNavigateRegister && (
            <button
              type="button"
              onClick={onNavigateRegister}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0F766E] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#115E59] whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Register Client
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
        <div className="relative md:col-span-5">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, phone, EMP ID, city, owner, project..."
            className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none md:col-span-2"
        >
          <option value="all">All Statuses</option>
          {CLIENT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          value={stageFilter}
          onChange={(e) => setStageFilter(e.target.value)}
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none md:col-span-3"
        >
          <option value="all">All Pipeline Stages</option>
          {PIPELINE_STAGES.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
        <select
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value)}
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none md:col-span-2"
        >
          <option value="all">All Sources</option>
          <option value="Direct">Direct</option>
          <option value="Broker">Broker</option>
        </select>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#B91C1C]">
          {error}
        </div>
      )}

      {loading && clients.length === 0 ? (
        <div className="h-64 animate-pulse rounded-lg border border-slate-200 bg-white" />
      ) : clients.length === 0 ? (
        <EmptyState
          title="No matching client records"
          description={
            isAdmin
              ? 'No client records matched your current filter criteria.'
              : 'You have not registered any clients matching these filters yet.'
          }
          actionLabel={!isAdmin && onNavigateRegister ? 'Register First Client' : undefined}
          onAction={!isAdmin ? onNavigateRegister : undefined}
        />
      ) : (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="max-h-[calc(100dvh-290px)] min-h-[300px] overflow-auto overscroll-x-contain">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-medium text-slate-500 shadow-[inset_0_-1px_0_#e2e8f0]">
                <tr>
                  <th className="px-5 py-3">Record</th>
                  <th className="px-4 py-3">Client</th>
                  <th className="px-4 py-3">Project / Interest</th>
                  {isAdmin && <th className="px-4 py-3">Owner</th>}
                  <th className="px-4 py-3">Stage</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Booking Value</th>
                  <th className="px-5 py-3 text-right">Expiry</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {clients.map((c) => {
                  const left = daysRemaining(c.ownershipExpiryDate);
                  return (
                    <tr
                      key={c.id}
                      onClick={() => onSelectClient(c.id)}
                      className="group cursor-pointer transition-colors duration-150 hover:bg-teal-50/35"
                    >
                      <td className="px-5 py-3 font-mono text-xs font-medium text-slate-700 transition-colors group-hover:text-[#0F766E] whitespace-nowrap">
                        {c.recordNumber}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{c.name}</p>
                        <p className="font-mono text-xs text-slate-500">
                          {c.normalizedPhone} · {c.city}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        <p className="font-medium">{c.projectName || 'Unassigned'}</p>
                        <p className="text-slate-500">{c.propertyType || c.budgetRange || '—'}</p>
                      </td>
                      {isAdmin && (
                        <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap">
                          <p className="font-medium">{c.ownerName}</p>
                          <p className="text-slate-500">{c.source}</p>
                        </td>
                      )}
                      <td className="px-4 py-3 text-xs font-medium text-slate-800 whitespace-nowrap">
                        {c.pipelineStage}
                      </td>
                      <td className="px-4 py-3">
                        <StatusText value={c.status} />
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                        {c.bookingValue > 0 ? formatCurrencyINR(c.bookingValue) : '—'}
                      </td>
                      <td className="px-5 py-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        <span
                          className={
                            c.status === 'Expired'
                              ? 'text-[#B91C1C]'
                              : left <= settings.expiryWarningDays && c.status !== 'Dead Lead'
                              ? 'text-[#B45309]'
                              : 'text-slate-600'
                          }
                        >
                          {formatDate(c.ownershipExpiryDate)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {selectedClientId && (
        <ClientDetailDrawer
          clientId={selectedClientId}
          initialClient={activeClient}
          user={user}
          settings={settings}
          projects={projects}
          users={users}
          onClose={() => onSelectClient(null)}
          onUpdated={() => {
            loadList();
            onDataChanged();
          }}
        />
      )}
    </div>
  );
}

function ClientDetailDrawer({
  clientId,
  initialClient,
  user,
  settings,
  projects,
  users,
  onClose,
  onUpdated,
}: {
  clientId: string;
  initialClient: ClientRecord | null;
  user: PublicUser;
  settings: RegistrySettings;
  projects: ProjectRecord[];
  users: PublicUser[];
  onClose: () => void;
  onUpdated: () => void;
}) {
  const isAdmin = user.role === 'admin';
  const [client, setClient] = useState<ClientRecord | null>(initialClient);
  const [tab, setTab] = useState<'overview' | 'activity' | 'manage' | 'history'>('overview');
  const [err, setErr] = useState('');

  // Activity states
  const [interactionType, setInteractionType] = useState<InteractionType>('Call');
  const [interactionNote, setInteractionNote] = useState('');
  const [followUpDate, setFollowUpDate] = useState(initialClient?.nextFollowUpDate || '');
  const [followUpReason, setFollowUpReason] = useState(initialClient?.followUpReason || '');
  const [newTag, setNewTag] = useState('');

  // Renewal states
  const [renewReason, setRenewReason] = useState('');
  const [renewDecisionNote, setRenewDecisionNote] = useState('');

  // Admin manage states
  const [editName, setEditName] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editBudget, setEditBudget] = useState('');
  const [editType, setEditType] = useState('');
  const [editProjectId, setEditProjectId] = useState('');
  const [editBookingValue, setEditBookingValue] = useState('');
  const [editReason, setEditReason] = useState('');

  const [newStatus, setNewStatus] = useState<ClientStatus>('Active');
  const [statusReason, setStatusReason] = useState('');
  const [newStage, setNewStage] = useState<PipelineStage>('Lead');
  const [stageReason, setStageReason] = useState('');
  const [transferUserId, setTransferUserId] = useState('');
  const [transferReason, setTransferReason] = useState('');

  function syncForms(c: ClientRecord) {
    setFollowUpDate(c.nextFollowUpDate || '');
    setFollowUpReason(c.followUpReason || '');
    setEditName(c.name);
    setEditCity(c.city);
    setEditPhone(c.normalizedPhone);
    setEditEmail(c.email || '');
    setEditBudget(c.budgetRange || '');
    setEditType(c.propertyType || '');
    setEditProjectId(c.projectId || '');
    setEditBookingValue(String(c.bookingValue || 0));
    setNewStatus(c.status);
    setNewStage(c.pipelineStage);
  }

  useEffect(() => {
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
  }, [onClose]);

  useEffect(() => {
    api
      .getClient(clientId)
      .then((res) => {
        setClient(res.client);
        syncForms(res.client);
      })
      .catch((e) => setErr(e instanceof ApiError ? e.message : 'Unable to load client details.'));
  }, [clientId]);

  async function runAction(fn: () => Promise<{ client: ClientRecord }>, successMsg: string) {
    try {
      const res = await fn();
      setClient(res.client);
      syncForms(res.client);
      toast.success(successMsg);
      onUpdated();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Action failed.');
    }
  }

  const eligibleRecipients = users.filter((u) => u.role !== 'admin' && u.isActive && u.id !== client?.ownerId);
  const daysLeft = client ? daysRemaining(client.ownershipExpiryDate) : 999;
  const canRequestRenewal =
    client &&
    client.ownerId === user.id &&
    client.status !== 'Dead Lead' &&
    daysLeft <= settings.renewalWindowDays &&
    !client.renewalRequest;

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex justify-end overflow-hidden bg-slate-900/45 backdrop-blur-[1px] overscroll-contain animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label={client?.name ? `Client details for ${client.name}` : 'Client details'}
      onClick={onClose}
    >
      <div
        className="flex h-[100dvh] w-full max-w-2xl flex-col overflow-hidden bg-white shadow-2xl animate-drawer-enter"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header (pinned) */}
        <div className="flex shrink-0 items-start justify-between border-b border-slate-200 bg-white px-6 py-5">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span className="font-mono font-semibold text-slate-800">
                {client?.recordNumber || '...'}
              </span>
              <span>·</span>
              <span>{client?.source || ''}</span>
              {client && (
                <>
                  <span>·</span>
                  <StatusText value={client.status} />
                </>
              )}
            </div>
            <h3 className="mt-1 truncate font-display text-xl font-semibold text-slate-900">
              {client?.name || 'Loading client...'}
            </h3>
            {client && (
              <p className="mt-0.5 font-mono text-xs text-slate-500">
                {client.countryCode} {client.normalizedPhone} · Owner: {client.ownerName}
              </p>
            )}
          </div>
          <div className="flex items-center gap-1 no-print">
            <button
              type="button"
              onClick={() => window.print()}
              title="Print ownership proof"
              className="flex h-9 w-9 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <Printer className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close panel"
              className="flex h-9 w-9 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Sub-nav Tabs (pinned) */}
        <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-slate-200 bg-slate-50 px-6 py-2 no-print">
          {(
            [
              ['overview', 'Proof & Details'],
              ['activity', 'Follow-ups & Notes'],
              ...(isAdmin ? [['manage', 'Admin Actions']] : []),
              ['history', 'History'],
            ] as Array<[typeof tab, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setTab(key);
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                tab === key
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Body (independently scrollable) */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-5 space-y-5">
          {err && (
            <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#B91C1C]">
              {err}
            </div>
          )}

          {!client ? (
            <div className="h-40 animate-pulse rounded-lg bg-slate-100" />
          ) : tab === 'overview' ? (
            <div className="space-y-6">
              <div className="rounded-md border border-slate-200 bg-slate-50/70 p-4">
                <p className="text-xs font-medium text-slate-500">Ownership Certificate Summary</p>
                <div className="mt-3 grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
                  <div>
                    <p className="text-xs text-slate-500">Registered At</p>
                    <p className="mt-0.5 font-mono text-xs text-slate-900">
                      {formatDateTime(client.createdAt)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Expiry Date</p>
                    <p className="mt-0.5 font-mono text-xs text-slate-900">
                      {formatDate(client.ownershipExpiryDate)} ({daysLeft}d)
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Pipeline Stage</p>
                    <p className="mt-0.5 text-xs font-semibold text-slate-900">
                      {client.pipelineStage}
                    </p>
                  </div>
                </div>
              </div>

              <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-slate-500">Primary Phone</dt>
                  <dd className="mt-0.5 font-mono text-slate-900">
                    {client.countryCode} {client.normalizedPhone}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Alternate Phone</dt>
                  <dd className="mt-0.5 font-mono text-slate-900">
                    {client.altPhone ? `${client.altCountryCode || '+91'} ${client.altPhone}` : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Email</dt>
                  <dd className="mt-0.5 text-slate-900">{client.email || '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">City</dt>
                  <dd className="mt-0.5 text-slate-900">{client.city}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Linked Project</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {client.projectName || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Property Type / Budget</dt>
                  <dd className="mt-0.5 text-slate-900">
                    {[client.propertyType, client.budgetRange].filter(Boolean).join(' · ') || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Visit Schedule</dt>
                  <dd className="mt-0.5 font-mono text-xs text-slate-900">
                    {client.visitDate} · {client.visitTime}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Booking Value</dt>
                  <dd className="mt-0.5 font-mono text-slate-900">
                    {formatCurrencyINR(client.bookingValue)}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs text-slate-500">Property Interest & Notes</dt>
                  <dd className="mt-1 text-slate-700 leading-relaxed">
                    {client.propertyInterest && (
                      <span className="block font-medium text-slate-900">
                        {client.propertyInterest}
                      </span>
                    )}
                    {client.notes || '—'}
                  </dd>
                </div>
              </dl>

              {isAdmin && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-200 bg-slate-50/60 px-4 py-3 text-xs no-print">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-800">
                      GoHighLevel Sync:{' '}
                      <span
                        className={
                          client.ghlSyncStatus === 'Synced'
                            ? 'text-[#15803D]'
                            : client.ghlSyncStatus === 'Error'
                            ? 'text-[#B91C1C]'
                            : 'text-slate-500'
                        }
                      >
                        {client.ghlSyncStatus || 'Not Synced'}
                      </span>
                    </p>
                    <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
                      {client.ghlContactId
                        ? `ID: ${client.ghlContactId}`
                        : client.ghlLastError || 'Ready to push to GoHighLevel CRM'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      runAction(
                        () => api.ghlSyncClient(client.id),
                        'Client synced to GoHighLevel.'
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-800 transition-colors hover:border-[#0F766E] hover:text-[#0F766E] whitespace-nowrap"
                  >
                    <Send className="h-3 w-3" />
                    {client.ghlSyncStatus === 'Synced' ? 'Re-sync to GHL' : 'Push to GHL'}
                  </button>
                </div>
              )}

              {/* Tags */}
              <div className="border-t border-slate-100 pt-4">
                <p className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                  <Tag className="h-3.5 w-3.5" />
                  Client Tags
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-700">
                  {client.tags.length === 0 ? (
                    <span className="text-slate-400">No tags attached</span>
                  ) : (
                    client.tags.map((t) => (
                      <span key={t} className="inline-flex items-center gap-1 font-medium">
                        {t}
                        <button
                          type="button"
                          onClick={() =>
                            runAction(() => api.updateTag(client.id, t, 'remove'), `Removed tag "${t}".`)
                          }
                          className="text-slate-400 hover:text-[#B91C1C]"
                          title={`Remove ${t}`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))
                  )}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newTag.trim()) return;
                    runAction(
                      () => api.updateTag(client.id, newTag.trim(), 'add'),
                      `Added tag "${newTag.trim()}".`
                    );
                    setNewTag('');
                  }}
                  className="mt-3 flex gap-2 no-print"
                >
                  <input
                    type="text"
                    value={newTag}
                    onChange={(e) => setNewTag(e.target.value)}
                    placeholder="Add tag..."
                    className="w-48 rounded-md border border-slate-300 px-3 py-1.5 text-xs focus:border-[#0F766E] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Add
                  </button>
                </form>
              </div>

              {/* Renewal Section */}
              {client.renewalRequest && (
                <div className="rounded-md border border-amber-200 bg-amber-50 p-4 space-y-3">
                  <p className="text-sm font-semibold text-[#B45309]">
                    Pending Renewal Request
                  </p>
                  <p className="text-xs text-slate-700">
                    Requested by {client.renewalRequest.requestedByName} on{' '}
                    {formatDateTime(client.renewalRequest.requestedAt)}:{' '}
                    <span className="font-medium">{client.renewalRequest.reason}</span>
                  </p>
                  {isAdmin && (
                    <div className="space-y-2 pt-1">
                      <input
                        type="text"
                        value={renewDecisionNote}
                        onChange={(e) => setRenewDecisionNote(e.target.value)}
                        placeholder="Decision note (optional)"
                        className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            runAction(
                              () => api.decideRenewal(client.id, 'approve', renewDecisionNote),
                              'Renewal approved.'
                            )
                          }
                          className="rounded-md bg-[#0F766E] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#115E59]"
                        >
                          Approve (+{settings.ownershipValidityDays}d)
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            runAction(
                              () => api.decideRenewal(client.id, 'reject', renewDecisionNote),
                              'Renewal rejected.'
                            )
                          }
                          className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-[#B91C1C] hover:bg-red-50"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {canRequestRenewal && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    runAction(
                      () => api.requestRenewal(client.id, renewReason.trim()),
                      'Renewal request sent to administrators.'
                    );
                    setRenewReason('');
                  }}
                  className="rounded-md border border-slate-200 p-4 space-y-2.5 no-print"
                >
                  <p className="text-xs font-semibold text-slate-900">
                    Request Ownership Renewal ({daysLeft <= 0 ? 'Expired' : `${daysLeft}d remaining`})
                  </p>
                  <textarea
                    required
                    rows={2}
                    value={renewReason}
                    onChange={(e) => setRenewReason(e.target.value)}
                    placeholder="Reason for extending ownership validity..."
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs focus:border-[#0F766E] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-md bg-[#0F766E] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#115E59]"
                  >
                    Submit Renewal Request
                  </button>
                </form>
              )}
            </div>
          ) : tab === 'activity' ? (
            <div className="space-y-6">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runAction(
                    () => api.updateFollowUp(client.id, followUpDate, followUpReason),
                    'Follow-up schedule saved.'
                  );
                }}
                className="space-y-3 border-b border-slate-200 pb-6"
              >
                <h4 className="text-sm font-semibold text-slate-900">Next Follow-up</h4>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input
                    type="date"
                    value={followUpDate}
                    onChange={(e) => setFollowUpDate(e.target.value)}
                    className="rounded-md border border-slate-300 px-3 py-2 font-mono text-sm focus:border-[#0F766E] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={followUpReason}
                    onChange={(e) => setFollowUpReason(e.target.value)}
                    placeholder="Follow-up purpose"
                    className="rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-[#0F766E] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-md border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
                >
                  Save Follow-up
                </button>
              </form>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!interactionNote.trim()) return;
                  runAction(
                    () => api.addInteraction(client.id, interactionType, interactionNote.trim()),
                    'Interaction logged.'
                  );
                  setInteractionNote('');
                }}
                className="space-y-3 border-b border-slate-200 pb-6"
              >
                <h4 className="text-sm font-semibold text-slate-900">Log Interaction</h4>
                <select
                  value={interactionType}
                  onChange={(e) => setInteractionType(e.target.value as InteractionType)}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#0F766E] focus:outline-none sm:w-48"
                >
                  {INTERACTION_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <textarea
                  required
                  rows={3}
                  value={interactionNote}
                  onChange={(e) => setInteractionNote(e.target.value)}
                  placeholder="Summary of call, visit, WhatsApp message, or email..."
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-[#0F766E] focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-md bg-[#0F766E] px-4 py-2 text-xs font-medium text-white hover:bg-[#115E59]"
                >
                  Add Interaction
                </button>
              </form>

              <div className="space-y-3">
                <h4 className="text-sm font-semibold text-slate-900">Interaction Trail</h4>
                {client.interactions.length === 0 ? (
                  <p className="text-sm text-slate-500">No interactions recorded yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {client.interactions.map((i) => (
                      <div key={i.id} className="py-3">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="font-semibold text-slate-900">
                            {i.type} · {i.actorName}
                          </span>
                          <span className="font-mono text-slate-400">
                            {formatDateTime(i.createdAt)}
                          </span>
                        </div>
                        <p className="mt-1 text-sm text-slate-700">{i.note}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : tab === 'manage' && isAdmin ? (
            <div className="space-y-7">
              {/* Transfer Ownership */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runAction(
                    () => api.transferClient(client.id, transferUserId, transferReason.trim()),
                    'Ownership transferred.'
                  );
                  setTransferReason('');
                }}
                className="space-y-3 border-b border-slate-200 pb-6"
              >
                <h4 className="text-sm font-semibold text-slate-900">Transfer Ownership</h4>
                <select
                  required
                  value={transferUserId}
                  onChange={(e) => setTransferUserId(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Select active agent or broker</option>
                  {eligibleRecipients.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.role === 'agent' ? 'Direct Agent' : 'External Broker'})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={transferReason}
                  onChange={(e) => setTransferReason(e.target.value)}
                  placeholder="Mandatory reason for ownership transfer"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  className="rounded-md bg-[#0F766E] px-4 py-2 text-xs font-medium text-white hover:bg-[#115E59]"
                >
                  Transfer Ownership
                </button>
              </form>

              {/* Change Stage */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runAction(
                    () =>
                      api.changeClientStage(
                        client.id,
                        newStage,
                        stageReason.trim(),
                        Number(editBookingValue) || 0
                      ),
                    `Pipeline stage updated to ${newStage}.`
                  );
                  setStageReason('');
                }}
                className="space-y-3 border-b border-slate-200 pb-6"
              >
                <h4 className="text-sm font-semibold text-slate-900">Update Sales Pipeline Stage</h4>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <select
                    value={newStage}
                    onChange={(e) => setNewStage(e.target.value as PipelineStage)}
                    className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {PIPELINE_STAGES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={0}
                    value={editBookingValue}
                    onChange={(e) => setEditBookingValue(e.target.value)}
                    placeholder="Booking value (INR)"
                    className="rounded-md border border-slate-300 px-3 py-2 font-mono text-sm"
                  />
                </div>
                <input
                  type="text"
                  required
                  value={stageReason}
                  onChange={(e) => setStageReason(e.target.value)}
                  placeholder="Mandatory reason for stage change"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-900 hover:bg-slate-50"
                >
                  Save Stage
                </button>
              </form>

              {/* Change Status */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runAction(
                    () => api.changeClientStatus(client.id, newStatus, statusReason.trim()),
                    `Client status updated to ${newStatus}.`
                  );
                  setStatusReason('');
                }}
                className="space-y-3 border-b border-slate-200 pb-6"
              >
                <h4 className="text-sm font-semibold text-slate-900">Change Client Status</h4>
                <select
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value as ClientStatus)}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {CLIENT_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={statusReason}
                  onChange={(e) => setStatusReason(e.target.value)}
                  placeholder="Mandatory reason for status change"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-900 hover:bg-slate-50"
                >
                  Save Status
                </button>
              </form>

              {/* Edit Details */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runAction(
                    () =>
                      api.editClient(client.id, {
                        name: editName,
                        city: editCity,
                        phone: editPhone,
                        email: editEmail,
                        budgetRange: editBudget,
                        propertyType: editType,
                        projectId: editProjectId,
                        bookingValue: Number(editBookingValue) || 0,
                        reason: editReason.trim(),
                      }),
                    'Client record updated.'
                  );
                  setEditReason('');
                }}
                className="space-y-3"
              >
                <h4 className="text-sm font-semibold text-slate-900">Edit Client Information</h4>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    placeholder="Client name"
                    className="rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    value={editCity}
                    onChange={(e) => setEditCity(e.target.value)}
                    placeholder="City"
                    className="rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                  <input
                    type="tel"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    placeholder="10-digit phone"
                    className="rounded-md border border-slate-300 px-3 py-2 font-mono text-sm"
                  />
                  <input
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    placeholder="Email"
                    className="rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                  <select
                    value={editType}
                    onChange={(e) => setEditType(e.target.value)}
                    className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Property type</option>
                    {PROPERTY_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                  <select
                    value={editProjectId}
                    onChange={(e) => setEditProjectId(e.target.value)}
                    className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">No project linked</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={editBudget}
                    onChange={(e) => setEditBudget(e.target.value)}
                    placeholder="Budget range"
                    className="rounded-md border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
                  />
                </div>
                <input
                  type="text"
                  required
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  placeholder="Mandatory reason for editing record"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  className="rounded-md bg-[#0F766E] px-4 py-2 text-xs font-medium text-white hover:bg-[#115E59]"
                >
                  Save Changes
                </button>
              </form>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {client.history.map((h) => (
                <div key={h.id} className="py-3">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-900">{h.action}</span>
                    <span className="font-mono text-slate-400">{formatDateTime(h.timestamp)}</span>
                  </div>
                  <p className="mt-1 text-sm text-slate-700">{h.summary}</p>
                  {h.reason && (
                    <p className="mt-0.5 text-xs text-slate-500">Reason: {h.reason}</p>
                  )}
                  <p className="mt-0.5 text-[11px] text-slate-400">By {h.actorName}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
