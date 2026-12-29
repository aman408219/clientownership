import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  Copy,
  GitBranch,
  KeyRound,
  RefreshCw,
  Save,
  Search,
  Send,
  ShieldCheck,
  Webhook,
  Clock,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { api, ApiError } from '../api';
import type {
  ClientRecord,
  GhlContactPreview,
  GhlPipelineSummary,
  GhlSettings,
  GhlStatusResponse,
  GhlSyncDirection,
  GhlSyncLogRecord,
  PublicUser,
} from '../types';
import { AnimatedValue, EmptyState, formatDateTime } from './SharedUI';

type TabKey = 'sync' | 'webhooks' | 'pipelines' | 'logs';

interface IntegrationsViewProps {
  onDataChanged: () => void;
  onOpenClient: (clientId: string) => void;
  refreshSignal: number;
}

const SAMPLE_WEBHOOK_PAYLOAD = `{
  "event": "ContactCreate",
  "contact": {
    "id": "ghl_abc123",
    "firstName": "Aarav",
    "lastName": "Mehta",
    "phone": "+919876501234",
    "email": "aarav.mehta@example.com",
    "city": "Gurugram",
    "source": "Facebook Lead Form",
    "tags": ["Website", "3 BHK"]
  },
  "customData": {
    "budget": "2 Cr - 3 Cr",
    "propertyInterest": "Emperium Premiere"
  }
}`;

export function IntegrationsView({
  onDataChanged,
  onOpenClient,
  refreshSignal,
}: IntegrationsViewProps) {
  const [tab, setTab] = useState<TabKey>('sync');
  const [status, setStatus] = useState<GhlStatusResponse | null>(null);
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [logs, setLogs] = useState<GhlSyncLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [error, setError] = useState('');

  // Connection test state
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
    httpStatus?: number;
    latencyMs?: number;
  } | null>(null);

  // GET Contacts pull state
  const [ghlQuery, setGhlQuery] = useState('');
  const [fetchingContacts, setFetchingContacts] = useState(false);
  const [ghlContacts, setGhlContacts] = useState<GhlContactPreview[]>([]);
  const [ghlContactsMeta, setGhlContactsMeta] = useState<{ total: number; latencyMs: number } | null>(
    null
  );
  const [selectedContactIds, setSelectedContactIds] = useState<Set<string>>(new Set());
  const [importOwnerId, setImportOwnerId] = useState('');
  const [importing, setImporting] = useState(false);

  // POST Push COR Clients state
  const [pushSearch, setPushSearch] = useState('');
  const [syncingClientId, setSyncingClientId] = useState<string | null>(null);
  const [bulkSyncing, setBulkSyncing] = useState(false);

  // Pipelines state
  const [pipelines, setPipelines] = useState<GhlPipelineSummary[]>([]);
  const [loadingPipelines, setLoadingPipelines] = useState(false);
  const [pipelinesLoaded, setPipelinesLoaded] = useState(false);

  // Webhook & Auto-sync settings form
  const [formSettings, setFormSettings] = useState<GhlSettings>({
    autoSyncOnRegister: false,
    autoSyncOnUpdate: false,
    outboundWebhookUrl: '',
    defaultImportOwnerId: '',
  });
  const [savingSettings, setSavingSettings] = useState(false);

  // Logs filter
  const [logFilter, setLogFilter] = useState<'ALL' | GhlSyncDirection>('ALL');

  const webhookUrl = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return `${origin}${status?.webhookPath || '/api/webhooks/ghl'}`;
  }, [status?.webhookPath]);

  async function loadAll() {
    try {
      const [stRes, usrRes, cliRes, logRes] = await Promise.all([
        api.ghlStatus(),
        api.listUsers(),
        api.listClients(),
        api.ghlGetLogs(),
      ]);
      setStatus(stRes);
      setFormSettings(stRes.settings);
      setImportOwnerId((prev) => prev || stRes.settings.defaultImportOwnerId || '');
      setUsers(usrRes.users.filter((u) => u.isActive));
      setClients(cliRes.clients);
      setLogs(logRes.logs);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load GoHighLevel integration state.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, [refreshSignal]);

  function handleCopy(id: string, text: string) {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(id);
    window.setTimeout(() => setCopiedKey((prev) => (prev === id ? null : prev)), 1800);
  }

  async function handleTestConnection() {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await api.ghlTestConnection();
      setTestResult({
        ok: res.ok,
        message: res.message,
        httpStatus: res.httpStatus,
        latencyMs: res.latencyMs,
      });
      toast[res.ok ? 'success' : 'error'](res.message);
      await loadAll();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Connection test failed.';
      setTestResult({ ok: false, message: msg });
      toast.error(msg);
      await loadAll();
    } finally {
      setTesting(false);
    }
  }

  async function handleFetchContacts(e?: React.FormEvent) {
    if (e) e.preventDefault();
    setFetchingContacts(true);
    try {
      const res = await api.ghlGetContacts(ghlQuery.trim() || undefined, 25);
      setGhlContacts(res.contacts);
      setGhlContactsMeta({ total: res.total, latencyMs: res.latencyMs });
      // Pre-select contacts that are valid and not already owned in COR
      const selectable = new Set(
        res.contacts
          .filter((c) => !c.alreadyInCor && Boolean(c.normalizedPhone))
          .map((c) => c.id)
      );
      setSelectedContactIds(selectable);
      toast.success(`Fetched ${res.contacts.length} contact(s) from GoHighLevel in ${res.latencyMs}ms.`);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to fetch contacts from GoHighLevel.');
      await loadAll();
    } finally {
      setFetchingContacts(false);
    }
  }

  function toggleSelectContact(id: string) {
    setSelectedContactIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleImportSelected() {
    const selected = ghlContacts.filter((c) => selectedContactIds.has(c.id));
    if (selected.length === 0) return;
    setImporting(true);
    try {
      const res = await api.ghlImportContacts(
        selected.map((c) => ({
          id: c.id,
          name: c.name,
          phone: c.phone,
          email: c.email,
          city: c.city,
          source: c.source,
          tags: c.tags,
        })),
        importOwnerId || undefined
      );
      toast[res.imported > 0 ? 'success' : 'info'](`Import complete — ${res.imported} imported, ${res.skipped} duplicate(s) skipped, ${res.errors} invalid phone.`);
      setSelectedContactIds(new Set());
      onDataChanged();
      await loadAll();
      // Refresh match status against newly imported records
      if (res.imported > 0 && status?.apiKeyConfigured) {
        const refreshed = await api.ghlGetContacts(ghlQuery.trim() || undefined, 25).catch(() => null);
        if (refreshed) {
          setGhlContacts(refreshed.contacts);
          setGhlContactsMeta({ total: refreshed.total, latencyMs: refreshed.latencyMs });
        }
      }
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Import failed.');
    } finally {
      setImporting(false);
    }
  }

  async function handlePushSingle(client: ClientRecord) {
    setSyncingClientId(client.id);
    try {
      const res = await api.ghlSyncClient(client.id);
      toast.success(`Synced ${client.recordNumber} (${client.name}) to GoHighLevel${res.ghlContactId ? ` · ID ${res.ghlContactId}` : ''}.`);
      onDataChanged();
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : `Failed to push ${client.recordNumber}.`);
      await loadAll();
    } finally {
      setSyncingClientId(null);
    }
  }

  async function handleBulkPush() {
    setBulkSyncing(true);
    try {
      const res = await api.ghlSyncAll();
      if (res.attempted === 0) {
        toast.info('All active clients are already synced with GoHighLevel.');
      } else {
        toast[res.failed === 0 ? 'success' : 'info'](`Bulk push complete — ${res.synced} synced, ${res.failed} failed out of ${res.attempted} attempted.`);
      }
      onDataChanged();
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Bulk sync failed.');
      await loadAll();
    } finally {
      setBulkSyncing(false);
    }
  }

  async function handleLoadPipelines() {
    setLoadingPipelines(true);
    try {
      const res = await api.ghlGetPipelines();
      setPipelines(res.pipelines);
      setPipelinesLoaded(true);
      toast.success(`Loaded ${res.pipelines.length} pipeline(s) from GoHighLevel in ${res.latencyMs}ms.`);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Unable to fetch GoHighLevel pipelines.');
      await loadAll();
    } finally {
      setLoadingPipelines(false);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await api.updateGhlSettings(formSettings);
      setFormSettings(res.settings);
      toast.success('GoHighLevel sync & webhook preferences saved.');
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Unable to save integration settings.');
    } finally {
      setSavingSettings(false);
    }
  }

  const pushClients = useMemo(() => {
    const q = pushSearch.trim().toLowerCase();
    return clients
      .filter((c) => c.status !== 'Dead Lead')
      .filter((c) =>
        !q
          ? true
          : c.name.toLowerCase().includes(q) ||
            c.recordNumber.toLowerCase().includes(q) ||
            c.normalizedPhone.includes(q) ||
            (c.city || '').toLowerCase().includes(q)
      );
  }, [clients, pushSearch]);

  const filteredLogs = useMemo(() => {
    if (logFilter === 'ALL') return logs;
    return logs.filter((l) => l.direction === logFilter);
  }, [logs, logFilter]);

  const eligibleOwners = users.filter((u) => u.isActive);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white" />
          ))}
        </div>
        <div className="h-80 animate-pulse rounded-xl border border-slate-200 bg-white" />
      </div>
    );
  }

  const allCoreReady = Boolean(status?.apiKeyConfigured && status?.webhookSecretConfigured);

  return (
    <div className="space-y-6">
      {/* Executive Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200/90 pb-5 sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Webhook className="h-3.5 w-3.5 text-[#0F766E]" />
            <span>External CRM Bridge</span>
            <span>·</span>
            <span className={allCoreReady ? 'text-[#15803D]' : 'text-[#B45309]'}>
              {allCoreReady ? 'Ready' : 'Setup Needed'}
            </span>
          </div>
          <h2 className="mt-1 font-display text-2xl font-semibold tracking-tight text-slate-900">
            GoHighLevel Integration
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Two-way GET &amp; POST sync for contacts, pipelines, and verified inbound/outbound webhooks.
            All credentials stay encrypted in server secrets and are never exposed in the browser.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleTestConnection}
            disabled={testing || !status?.apiKeyConfigured}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 shadow-xs transition-all duration-150 hover:border-slate-400 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${testing ? 'animate-spin' : ''}`} />
            {testing ? 'Testing...' : 'Test Connection'}
          </button>
          <button
            type="button"
            onClick={handleBulkPush}
            disabled={bulkSyncing || !status?.apiKeyConfigured}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-3.5 py-2 text-xs font-medium text-white shadow-sm transition-all duration-150 hover:-translate-y-px hover:bg-[#115E59] hover:shadow disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
          >
            <ArrowUpFromLine className="h-3.5 w-3.5" />
            {bulkSyncing ? 'Syncing...' : 'Push Unsynced'}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#B91C1C]">
          {error}
        </div>
      )}

      {/* Test connection result readout */}
      {testResult && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-xs animate-fade-in ${
            testResult.ok
              ? 'border-emerald-200 bg-white text-slate-800'
              : 'border-red-200 bg-white text-[#B91C1C]'
          }`}
        >
          <div className="flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full ${testResult.ok ? 'bg-[#15803D]' : 'bg-[#B91C1C]'}`}
            />
            <span className="font-medium">{testResult.message}</span>
          </div>
          <div className="flex items-center gap-3 font-mono text-[11px] text-slate-500">
            {testResult.httpStatus ? <span>HTTP {testResult.httpStatus}</span> : null}
            {typeof testResult.latencyMs === 'number' ? <span>{testResult.latencyMs}ms</span> : null}
          </div>
        </div>
      )}

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="group rounded-xl border border-slate-200 border-t-[3px] border-t-[#15803D] bg-white p-5 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md">
          <p className="text-xs font-medium text-[#15803D]">Synced COR Clients</p>
          <p className="mt-2 font-display text-3xl font-semibold tracking-tight text-slate-900 tabular-nums">
            <AnimatedValue value={status?.stats.syncedCount ?? 0} />
          </p>
          <p className="mt-1 text-xs text-slate-500">Linked with GoHighLevel</p>
        </div>

        <div className="group rounded-xl border border-slate-200 border-t-[3px] border-t-[#1E3A5F] bg-white p-5 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md">
          <p className="text-xs font-medium text-[#1E3A5F]">Pending Push</p>
          <p className="mt-2 font-display text-3xl font-semibold tracking-tight text-slate-900 tabular-nums">
            <AnimatedValue value={status?.stats.unsyncedCount ?? 0} />
          </p>
          <p className="mt-1 text-xs text-slate-500">Active records awaiting POST</p>
        </div>

        <div className="group rounded-xl border border-slate-200 border-t-[3px] border-t-[#9F1239] bg-white p-5 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md">
          <p className="text-xs font-medium text-[#9F1239]">Sync Errors</p>
          <p
            className={`mt-2 font-display text-3xl font-semibold tracking-tight tabular-nums ${
              (status?.stats.errorCount ?? 0) > 0 ? 'text-[#9F1239]' : 'text-slate-900'
            }`}
          >
            <AnimatedValue value={status?.stats.errorCount ?? 0} />
          </p>
          <p className="mt-1 text-xs text-slate-500">Inspect details in Activity Log</p>
        </div>

        <div className="group rounded-xl border border-slate-200 border-t-[3px] border-t-[#0284C7] bg-white p-5 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md">
          <p className="text-xs font-medium text-[#0369A1]">API &amp; Webhook Events</p>
          <p className="mt-2 font-display text-3xl font-semibold tracking-tight text-slate-900 tabular-nums">
            <AnimatedValue value={status?.stats.totalEvents ?? 0} />
          </p>
          <p className="mt-1 font-mono text-[11px] text-slate-500">
            {status?.stats.inboundCount ?? 0} in · {status?.stats.outboundCount ?? 0} out
          </p>
        </div>
      </div>

      {/* Secure Server Secrets Checklist (no secret inputs in browser!) */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
        <div className="flex flex-col justify-between gap-2 border-b border-slate-100 pb-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0F172A] text-teal-300">
              <KeyRound className="h-4 w-4" />
            </div>
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Server Environment Secrets
              </h3>
              <p className="text-xs text-slate-500">
                Add these in <span className="font-medium text-slate-700">Settings → Secrets</span>.
                Values remain server-side only.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500 font-mono">
            <span>Mode: {(status?.apiMode || 'v2').toUpperCase()}</span>
            <span>·</span>
            <span>{status?.baseUrl.replace('https://', '')}</span>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
          {[
            {
              key: 'GHL_API_KEY',
              label: 'Private Integration Token / API Key',
              configured: Boolean(status?.apiKeyConfigured),
              required: true,
              hint: 'Required for GET contacts/pipelines & POST upsert.',
            },
            {
              key: 'GHL_LOCATION_ID',
              label: 'Sub-Account Location ID',
              configured: Boolean(status?.locationIdConfigured),
              required: status?.apiMode !== 'v1',
              hint: 'Recommended for GHL API v2 sub-account scoping.',
            },
            {
              key: 'GHL_WEBHOOK_SECRET',
              label: 'Inbound Webhook Secret',
              configured: Boolean(status?.webhookSecretConfigured),
              required: true,
              hint: 'Verified via X-Webhook-Secret header on inbound POST.',
            },
          ].map((item) => (
            <div
              key={item.key}
              className="flex flex-col justify-between rounded-lg border border-slate-200/80 bg-slate-50/60 p-3.5 transition-colors hover:border-slate-300 hover:bg-slate-50"
            >
              <div className="flex items-start justify-between gap-2">
                <code className="font-mono text-xs font-semibold text-slate-900">{item.key}</code>
                <button
                  type="button"
                  onClick={() => handleCopy(item.key, item.key)}
                  title={`Copy ${item.key}`}
                  className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-700"
                >
                  {copiedKey === item.key ? (
                    <Check className="h-3.5 w-3.5 text-[#15803D]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
              <p className="mt-1 text-xs font-medium text-slate-700">{item.label}</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">{item.hint}</p>
              <div className="mt-2.5 flex items-center gap-1.5 text-[11px] font-medium">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    item.configured ? 'bg-[#15803D]' : item.required ? 'bg-[#B45309]' : 'bg-slate-400'
                  }`}
                />
                <span
                  className={
                    item.configured
                      ? 'text-[#15803D]'
                      : item.required
                      ? 'text-[#B45309]'
                      : 'text-slate-500'
                  }
                >
                  {item.configured ? 'Configured' : item.required ? 'Not Set' : 'Optional'}
                </span>
              </div>
            </div>
          ))}
        </div>

        <p className="mt-3 text-[11px] text-slate-500">
          Using a legacy GHL v1 API key? Optionally add <code className="font-mono text-slate-700">GHL_BASE_URL</code> set to{' '}
          <code className="font-mono text-slate-700">https://rest.gohighlevel.com</code>.
        </p>
      </div>

      {/* Segmented Navigation Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto rounded-lg border border-slate-200/80 bg-white p-1 w-fit max-w-full shadow-xs">
        {(
          [
            { key: 'sync', label: 'Contacts Sync (GET / POST)', icon: RefreshCw },
            { key: 'webhooks', label: 'Webhooks & Auto-Sync', icon: Webhook },
            { key: 'pipelines', label: 'Pipelines (GET)', icon: GitBranch },
            { key: 'logs', label: `Activity Log (${logs.length})`, icon: Activity },
          ] as Array<{ key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-medium transition-all duration-150 whitespace-nowrap ${
                active
                  ? 'bg-[#0F172A] text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {tab === 'sync' && (
        <div className="space-y-6 animate-fade-in">
          {/* GET — Pull Contacts from GoHighLevel */}
          <section className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-xs">
            <div className="flex flex-col justify-between gap-4 border-b border-slate-100 px-5 py-4 lg:flex-row lg:items-center">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-50 text-[#0F766E]">
                  <ArrowDownToLine className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    Pull Contacts from GoHighLevel (GET)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Preview live GHL contacts with automatic phone normalization &amp; COR duplicate detection before importing.
                  </p>
                </div>
              </div>

              <form onSubmit={handleFetchContacts} className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={ghlQuery}
                    onChange={(e) => setGhlQuery(e.target.value)}
                    placeholder="Filter by name, phone, email..."
                    className="w-56 rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-3 text-xs text-slate-900 focus:border-[#0F766E] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={fetchingContacts || !status?.apiKeyConfigured}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#115E59] disabled:opacity-50 whitespace-nowrap"
                >
                  <ArrowDownToLine className="h-3.5 w-3.5" />
                  {fetchingContacts ? 'Fetching...' : 'Fetch Contacts'}
                </button>
              </form>
            </div>

            {ghlContacts.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <p className="text-sm font-medium text-slate-700">
                  {status?.apiKeyConfigured
                    ? 'Click Fetch Contacts to pull live records from GoHighLevel.'
                    : 'Configure GHL_API_KEY in Settings → Secrets to fetch live contacts.'}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Fetched contacts are checked against existing COR registrations (Dead Leads excluded).
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-5 py-3 text-xs">
                  <div className="flex items-center gap-3 text-slate-600">
                    <span>
                      Showing <strong className="text-slate-900">{ghlContacts.length}</strong>
                      {ghlContactsMeta ? ` of ${ghlContactsMeta.total}` : ''}
                    </span>
                    {ghlContactsMeta && (
                      <span className="font-mono text-[11px] text-slate-400">
                        {ghlContactsMeta.latencyMs}ms
                      </span>
                    )}
                    <span>·</span>
                    <span>{selectedContactIds.size} selected</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={importOwnerId}
                      onChange={(e) => setImportOwnerId(e.target.value)}
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-[#0F766E] focus:outline-none"
                    >
                      <option value="">Assign to default owner</option>
                      {eligibleOwners.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.role})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleImportSelected}
                      disabled={importing || selectedContactIds.size === 0}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#0F172A] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-45 whitespace-nowrap"
                    >
                      <Check className="h-3.5 w-3.5" />
                      {importing ? 'Importing...' : `Import Selected (${selectedContactIds.size})`}
                    </button>
                  </div>
                </div>

                <div className="max-h-[440px] overflow-auto overscroll-x-contain">
                  <table className="w-full text-left text-sm">
                    <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-medium text-slate-500 shadow-[inset_0_-1px_0_#e2e8f0]">
                      <tr>
                        <th className="w-10 px-5 py-3">
                          <span className="sr-only">Select</span>
                        </th>
                        <th className="px-4 py-3">GHL Contact</th>
                        <th className="px-4 py-3">Phone</th>
                        <th className="px-4 py-3">City / Source</th>
                        <th className="px-5 py-3 text-right">COR Match</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {ghlContacts.map((c) => {
                        const disabled = c.alreadyInCor || !c.normalizedPhone;
                        const checked = selectedContactIds.has(c.id);
                        return (
                          <tr
                            key={c.id}
                            className={`transition-colors ${
                              disabled ? 'bg-slate-50/40 text-slate-500' : 'hover:bg-teal-50/30'
                            }`}
                          >
                            <td className="px-5 py-3">
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={disabled}
                                onChange={() => toggleSelectContact(c.id)}
                                className="h-4 w-4 rounded border-slate-300 text-[#0F766E] focus:ring-[#0F766E] disabled:opacity-40"
                              />
                            </td>
                            <td className="px-4 py-3">
                              <p className="font-medium text-slate-900">{c.name}</p>
                              <p className="text-xs text-slate-500">{c.email || '—'}</p>
                            </td>
                            <td className="px-4 py-3 font-mono text-xs tabular-nums">
                              {c.normalizedPhone || c.phone || 'Missing'}
                            </td>
                            <td className="px-4 py-3 text-xs">
                              <p className="text-slate-800">{c.city || '—'}</p>
                              <p className="text-slate-400">{c.source || 'GoHighLevel'}</p>
                            </td>
                            <td className="px-5 py-3 text-right text-xs whitespace-nowrap">
                              {c.alreadyInCor && c.matchedClientId ? (
                                <button
                                  type="button"
                                  onClick={() => onOpenClient(c.matchedClientId!)}
                                  className="font-mono font-medium text-[#B45309] hover:underline"
                                >
                                  Exists · {c.matchedClientRecordNumber}
                                </button>
                              ) : c.isDeadLead ? (
                                <span className="font-medium text-[#0F766E]">
                                  Eligible (prior Dead Lead)
                                </span>
                              ) : !c.normalizedPhone ? (
                                <span className="text-[#B91C1C]">Invalid phone</span>
                              ) : (
                                <span className="font-medium text-[#15803D]">New Lead</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>

          {/* POST — Push COR Clients to GoHighLevel */}
          <section className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-xs">
            <div className="flex flex-col justify-between gap-4 border-b border-slate-100 px-5 py-4 lg:flex-row lg:items-center">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-800">
                  <ArrowUpFromLine className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    Push COR Clients to GoHighLevel (POST)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Upsert individual records or bulk-push unsynced active clients directly to your GHL sub-account.
                  </p>
                </div>
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="search"
                  value={pushSearch}
                  onChange={(e) => setPushSearch(e.target.value)}
                  placeholder="Search COR clients..."
                  className="w-56 rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-3 text-xs text-slate-900 focus:border-[#0F766E] focus:outline-none"
                />
              </div>
            </div>

            {pushClients.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No active client records"
                  description="Once clients are registered in Emperium COR, you can push them to GoHighLevel here."
                />
              </div>
            ) : (
              <div className="max-h-[460px] overflow-auto overscroll-x-contain">
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-medium text-slate-500 shadow-[inset_0_-1px_0_#e2e8f0]">
                    <tr>
                      <th className="px-5 py-3">Record</th>
                      <th className="px-4 py-3">Client</th>
                      <th className="px-4 py-3">Owner / Stage</th>
                      <th className="px-4 py-3">GHL Status</th>
                      <th className="px-4 py-3">Last Synced</th>
                      <th className="px-5 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pushClients.slice(0, 30).map((c) => {
                      const isSyncing = syncingClientId === c.id;
                      const syncState = c.ghlSyncStatus || 'Not Synced';
                      return (
                        <tr key={c.id} className="transition-colors hover:bg-slate-50/70">
                          <td className="px-5 py-3">
                            <button
                              type="button"
                              onClick={() => onOpenClient(c.id)}
                              className="font-mono text-xs font-medium text-[#0F766E] hover:underline"
                            >
                              {c.recordNumber}
                            </button>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-900">{c.name}</p>
                            <p className="font-mono text-xs text-slate-500">{c.normalizedPhone}</p>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-700">
                            <p>{c.ownerName}</p>
                            <p className="text-slate-400">{c.pipelineStage}</p>
                          </td>
                          <td className="px-4 py-3 text-xs">
                            <span
                              className={`font-medium ${
                                syncState === 'Synced'
                                  ? 'text-[#15803D]'
                                  : syncState === 'Error'
                                  ? 'text-[#B91C1C]'
                                  : 'text-slate-500'
                              }`}
                            >
                              {syncState}
                            </span>
                            {c.ghlLastError && syncState === 'Error' && (
                              <p className="max-w-[200px] truncate text-[11px] text-[#B91C1C]">
                                {c.ghlLastError}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                            {c.ghlLastSyncedAt ? formatDateTime(c.ghlLastSyncedAt) : '—'}
                          </td>
                          <td className="px-5 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => handlePushSingle(c)}
                              disabled={isSyncing || bulkSyncing || !status?.apiKeyConfigured}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:border-[#0F766E] hover:text-[#0F766E] disabled:opacity-45 whitespace-nowrap"
                            >
                              <Send className={`h-3 w-3 ${isSyncing ? 'animate-pulse' : ''}`} />
                              {isSyncing
                                ? 'Pushing...'
                                : syncState === 'Synced'
                                ? 'Re-sync'
                                : 'Push'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'webhooks' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 animate-fade-in">
          {/* Inbound Webhook Endpoint Guide */}
          <section className="space-y-5 rounded-xl border border-slate-200/80 bg-white p-6 shadow-xs lg:col-span-6">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-50 text-[#0F766E]">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Inbound Webhook Endpoint
                </h3>
                <p className="text-xs text-slate-500">
                  Paste this URL into your GoHighLevel Workflow → Custom Webhook action.
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600">POST Endpoint URL</label>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={webhookUrl}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-800"
                />
                <button
                  type="button"
                  onClick={() => handleCopy('webhook_url', webhookUrl)}
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  {copiedKey === 'webhook_url' ? (
                    <Check className="h-3.5 w-3.5 text-[#15803D]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  Copy
                </button>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-4 text-xs text-slate-700 space-y-1.5">
              <p className="font-semibold text-slate-900">Required Security Header</p>
              <p className="font-mono text-[11px] text-slate-800">
                X-Webhook-Secret: &lt;value of GHL_WEBHOOK_SECRET&gt;
              </p>
              <p className="text-[11px] text-slate-500">
                Also accepts <code className="font-mono">Authorization: Bearer &lt;secret&gt;</code>.
                Requests without a valid secret are rejected (401/503).
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600">Example JSON Payload</span>
                <button
                  type="button"
                  onClick={() => handleCopy('sample_payload', SAMPLE_WEBHOOK_PAYLOAD)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0F766E] hover:underline"
                >
                  {copiedKey === 'sample_payload' ? (
                    <Check className="h-3 w-3" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  Copy sample
                </button>
              </div>
              <pre className="mt-1.5 overflow-x-auto rounded-lg border border-slate-800 bg-[#0F172A] p-4 font-mono text-[11px] leading-relaxed text-slate-200">
                {SAMPLE_WEBHOOK_PAYLOAD}
              </pre>
            </div>
          </section>

          {/* Auto-Sync & Outbound Webhook Settings */}
          <section className="rounded-xl border border-slate-200/80 bg-white p-6 shadow-xs lg:col-span-6">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Automation &amp; Outbound Webhook
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Control automatic POST syncing and optionally notify a GoHighLevel Workflow Inbound Webhook trigger when COR records change.
            </p>

            <form onSubmit={handleSaveSettings} className="mt-5 space-y-5">
              <div className="space-y-3">
                <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3.5 transition-colors hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={formSettings.autoSyncOnRegister}
                    onChange={(e) =>
                      setFormSettings((s) => ({ ...s, autoSyncOnRegister: e.target.checked }))
                    }
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0F766E] focus:ring-[#0F766E]"
                  />
                  <div>
                    <p className="text-sm font-medium text-slate-900">
                      Auto-push on new client registration
                    </p>
                    <p className="text-xs text-slate-500">
                      Automatically POST newly registered clients to GoHighLevel via Contacts Upsert.
                    </p>
                  </div>
                </label>

                <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3.5 transition-colors hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={formSettings.autoSyncOnUpdate}
                    onChange={(e) =>
                      setFormSettings((s) => ({ ...s, autoSyncOnUpdate: e.target.checked }))
                    }
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0F766E] focus:ring-[#0F766E]"
                  />
                  <div>
                    <p className="text-sm font-medium text-slate-900">
                      Auto-push on edits, status, stage &amp; transfers
                    </p>
                    <p className="text-xs text-slate-500">
                      Keep GHL contact tags and metadata aligned when admins modify a COR record.
                    </p>
                  </div>
                </label>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Default Owner for Inbound Webhook &amp; GHL Imports
                </label>
                <select
                  value={formSettings.defaultImportOwnerId}
                  onChange={(e) =>
                    setFormSettings((s) => ({ ...s, defaultImportOwnerId: e.target.value }))
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none"
                >
                  <option value="">First active agent / broker (automatic)</option>
                  {eligibleOwners.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.role})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Outbound Webhook URL (Optional, HTTPS only)
                </label>
                <input
                  type="url"
                  value={formSettings.outboundWebhookUrl}
                  onChange={(e) =>
                    setFormSettings((s) => ({ ...s, outboundWebhookUrl: e.target.value }))
                  }
                  placeholder="https://services.leadconnectorhq.com/hooks/..."
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-[#0F766E] focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Receives signed JSON events (<code className="font-mono">client.registered</code>,{' '}
                  <code className="font-mono">client.updated</code>,{' '}
                  <code className="font-mono">client.stage_changed</code>,{' '}
                  <code className="font-mono">client.transferred</code>). Private/local URLs are blocked.
                </p>
              </div>

              <button
                type="submit"
                disabled={savingSettings}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-4 py-2 text-xs font-medium text-white shadow-sm transition-all duration-150 hover:bg-[#115E59] disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {savingSettings ? 'Saving...' : 'Save Automation Settings'}
              </button>
            </form>
          </section>
        </div>
      )}

      {tab === 'pipelines' && (
        <section className="space-y-4 animate-fade-in">
          <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs sm:flex-row sm:items-center">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                GoHighLevel Pipelines &amp; Stages
              </h3>
              <p className="text-xs text-slate-500">
                Inspect live opportunity pipelines from your connected GHL sub-account via GET.
              </p>
            </div>
            <button
              type="button"
              onClick={handleLoadPipelines}
              disabled={loadingPipelines || !status?.apiKeyConfigured}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#115E59] disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingPipelines ? 'animate-spin' : ''}`} />
              {loadingPipelines ? 'Loading...' : pipelinesLoaded ? 'Refresh Pipelines' : 'Load Pipelines'}
            </button>
          </div>

          {!pipelinesLoaded ? (
            <EmptyState
              title="Pipelines not loaded yet"
              description={
                status?.apiKeyConfigured
                  ? 'Click Load Pipelines to retrieve live opportunity stages from GoHighLevel.'
                  : 'Add GHL_API_KEY and GHL_LOCATION_ID in Settings → Secrets first.'
              }
            />
          ) : pipelines.length === 0 ? (
            <EmptyState
              title="No pipelines found"
              description="Your connected GoHighLevel sub-account returned zero opportunity pipelines."
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {pipelines.map((p) => (
                <div
                  key={p.id}
                  className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs transition-all hover:border-slate-300"
                >
                  <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
                    <div>
                      <h4 className="font-display text-sm font-semibold text-slate-900">{p.name}</h4>
                      <p className="mt-0.5 font-mono text-[11px] text-slate-400">ID: {p.id}</p>
                    </div>
                    <span className="font-mono text-xs text-slate-500">
                      {p.stages.length} stages
                    </span>
                  </div>
                  <ol className="mt-3 space-y-2">
                    {p.stages.map((s, idx) => (
                      <li
                        key={s.id}
                        className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <span className="truncate font-medium text-slate-800">{s.name}</span>
                        </div>
                        <span className="font-mono text-[10px] text-slate-400 truncate max-w-[140px]">
                          {s.id}
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === 'logs' && (
        <section className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-xs animate-fade-in">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-slate-400" />
              <h3 className="font-display text-base font-semibold text-slate-900">
                Sync &amp; Webhook Activity
              </h3>
            </div>
            <div className="flex items-center gap-1.5">
              {(['ALL', 'GET', 'POST', 'WEBHOOK_IN', 'WEBHOOK_OUT'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setLogFilter(f)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    logFilter === f
                      ? 'bg-[#0F172A] text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {f === 'ALL' ? 'All' : f.replace('_', ' ')}
                </button>
              ))}
            </div>
          </div>

          {filteredLogs.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No integration events yet"
                description="Run a connection test, fetch/push contacts, or send an inbound webhook to see live activity here."
              />
            </div>
          ) : (
            <div className="max-h-[520px] overflow-auto overscroll-x-contain">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-medium text-slate-500 shadow-[inset_0_-1px_0_#e2e8f0]">
                  <tr>
                    <th className="px-5 py-3">Time</th>
                    <th className="px-4 py-3">Direction</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-5 py-3">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLogs.map((l) => (
                    <tr key={l.id} className="transition-colors hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                        {formatDateTime(l.timestamp)}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] font-medium text-slate-700 whitespace-nowrap">
                        {l.direction.replace('_', ' ')}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-900 whitespace-nowrap">
                        {l.action}
                        {l.httpStatus ? (
                          <span className="ml-1.5 font-mono text-[10px] text-slate-400">
                            {l.httpStatus}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-xs whitespace-nowrap">
                        <span
                          className={`font-medium ${
                            l.status === 'Success'
                              ? 'text-[#15803D]'
                              : l.status === 'Error'
                              ? 'text-[#B91C1C]'
                              : 'text-slate-500'
                          }`}
                        >
                          {l.status}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-600">{l.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
