import {
  addGhlLog,
  type DatabaseState,
  type StoredUser,
} from './store';
import type { ClientRecord, GhlPipelineSummary } from '../src/types';

const ALLOWED_GHL_HOSTS = new Set([
  'services.leadconnectorhq.com',
  'rest.gohighlevel.com',
]);

const DEFAULT_GHL_BASE_URL = 'https://services.leadconnectorhq.com';
const GHL_API_VERSION = '2021-07-28';
const FETCH_TIMEOUT_MS = 12000;

export interface GhlRuntimeConfig {
  apiKey: string;
  locationId: string;
  webhookSecret: string;
  baseUrl: string;
  apiMode: 'v2' | 'v1';
}

export function getGhlConfig(): GhlRuntimeConfig {
  const apiKey = (process.env.GHL_API_KEY || '').trim();
  const locationId = (process.env.GHL_LOCATION_ID || '').trim();
  const webhookSecret = (process.env.GHL_WEBHOOK_SECRET || '').trim();
  const rawBase = (process.env.GHL_BASE_URL || DEFAULT_GHL_BASE_URL).trim();

  let baseUrl = DEFAULT_GHL_BASE_URL;
  try {
    const parsed = new URL(rawBase);
    if (parsed.protocol === 'https:' && ALLOWED_GHL_HOSTS.has(parsed.hostname.toLowerCase())) {
      baseUrl = parsed.origin;
    }
  } catch {
    baseUrl = DEFAULT_GHL_BASE_URL;
  }

  const apiMode: 'v2' | 'v1' = baseUrl.includes('rest.gohighlevel.com') ? 'v1' : 'v2';
  return { apiKey, locationId, webhookSecret, baseUrl, apiMode };
}

function isPrivateOrLocalHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '0.0.0.0' ||
    h === '::1' ||
    h === '169.254.169.254' ||
    h === 'metadata.google.internal' ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h.endsWith('.localhost')
  ) {
    return true;
  }

  // Block IPv4 private / loopback / link-local / carrier-grade NAT ranges
  const ipv4Match = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }

  // Block IPv6 private / link-local prefixes
  if (h.includes(':')) {
    if (h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80') || h.startsWith('::ffff:')) {
      return true;
    }
  }

  return false;
}

export function isSafeOutboundWebhookUrl(raw: string): { ok: boolean; error?: string; url?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, url: '' };
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Outbound webhook URL must be a valid URL.' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'Outbound webhook URL must use HTTPS.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Outbound webhook URL cannot contain embedded credentials.' };
  }
  if (isPrivateOrLocalHostname(parsed.hostname)) {
    return { ok: false, error: 'Outbound webhook URL cannot target private or local network hosts.' };
  }
  return { ok: true, url: parsed.toString() };
}

export interface GhlHttpResult {
  ok: boolean;
  status: number;
  data: Record<string, unknown>;
  errorMessage?: string;
  latencyMs: number;
}

function extractGhlError(data: Record<string, unknown>, fallbackStatus: number): string {
  const candidates = [data.message, data.error, data.msg];
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim()) return c.trim().slice(0, 260);
    if (Array.isArray(c) && typeof c[0] === 'string') return c[0].trim().slice(0, 260);
  }
  return `GoHighLevel returned HTTP ${fallbackStatus}.`;
}

export async function ghlFetch(
  pathAndQuery: string,
  options: { method?: 'GET' | 'POST' | 'PUT'; body?: Record<string, unknown> } = {}
): Promise<GhlHttpResult> {
  const cfg = getGhlConfig();
  if (!cfg.apiKey) {
    return {
      ok: false,
      status: 0,
      data: {},
      errorMessage: 'GHL_API_KEY is not configured in server secrets.',
      latencyMs: 0,
    };
  }

  const method = options.method || 'GET';
  const normalizedPath = pathAndQuery.startsWith('/') ? pathAndQuery : `/${pathAndQuery}`;
  const fullUrl = new URL(normalizedPath, cfg.baseUrl);
  // Defense-in-depth: confirm origin never drifted outside allowlist
  if (!ALLOWED_GHL_HOSTS.has(fullUrl.hostname.toLowerCase()) || fullUrl.protocol !== 'https:') {
    return {
      ok: false,
      status: 0,
      data: {},
      errorMessage: 'Disallowed GoHighLevel API host.',
      latencyMs: 0,
    };
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${cfg.apiKey}`,
    Accept: 'application/json',
  };
  if (cfg.apiMode === 'v2') {
    headers.Version = GHL_API_VERSION;
  }
  if (options.body) {
    headers['Content-Type'] = 'application/json';
  }

  const startedAt = Date.now();
  try {
    const res = await fetch(fullUrl.toString(), {
      method,
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
      redirect: 'error',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    const latencyMs = Date.now() - startedAt;
    const text = await res.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      parsed = { raw: text.slice(0, 200) };
    }
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        data: parsed,
        errorMessage: extractGhlError(parsed, res.status),
        latencyMs,
      };
    }
    return { ok: true, status: res.status, data: parsed, latencyMs };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const msg =
      err instanceof Error ? err.message.slice(0, 200) : 'Network request to GoHighLevel failed.';
    return {
      ok: false,
      status: 0,
      data: {},
      errorMessage: msg,
      latencyMs,
    };
  }
}

export async function resolveGhlLocationId(): Promise<{
  locationId: string | null;
  error?: string;
}> {
  const cfg = getGhlConfig();
  if (cfg.apiMode === 'v1') {
    return { locationId: cfg.locationId || 'v1' };
  }
  if (cfg.locationId) {
    return { locationId: cfg.locationId };
  }
  // Best-effort lookup when only GHL_API_KEY is supplied (works for keys with locations.readonly)
  const lookup = await ghlFetch('/locations/search?limit=1');
  if (lookup.ok && Array.isArray(lookup.data.locations) && lookup.data.locations.length > 0) {
    const first = lookup.data.locations[0] as Record<string, unknown>;
    if (typeof first.id === 'string' && first.id.trim()) {
      return { locationId: first.id.trim() };
    }
  }
  return {
    locationId: null,
    error:
      'GHL_LOCATION_ID is missing. Add your Sub-Account Location ID to Settings -> Secrets (GHL_LOCATION_ID) so API v2 requests know which sub-account to query.',
  };
}

export function formatPhoneE164(countryCode: string, normalizedPhone: string): string {
  const cc = (countryCode || '+91').trim();
  const cleanCc = cc.startsWith('+') ? cc : `+${cc.replace(/\D/g, '') || '91'}`;
  return `${cleanCc}${normalizedPhone}`;
}

export function splitClientName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: 'Client', lastName: '' };
  if (parts.length === 1) return { firstName: parts[0], lastName: '' };
  return { firstName: parts[0], lastName: parts.slice(1).join(' ') };
}

export function resolveDefaultImportOwner(state: DatabaseState): StoredUser | null {
  const configuredId = state.ghlSettings.defaultImportOwnerId;
  if (configuredId) {
    const found = state.users.find((u) => u.id === configuredId && u.isActive);
    if (found) return found;
  }
  const activeMember = state.users.find((u) => u.isActive && u.role !== 'admin');
  if (activeMember) return activeMember;
  return state.users.find((u) => u.isActive && u.role === 'admin') || null;
}

export async function syncClientToGhl(
  state: DatabaseState,
  client: ClientRecord,
  triggerLabel: string
): Promise<{ ok: boolean; ghlContactId?: string; httpStatus?: number; error?: string }> {
  const cfg = getGhlConfig();
  if (!cfg.apiKey) {
    addGhlLog(state, {
      direction: 'POST',
      action: triggerLabel,
      status: 'Skipped',
      entityType: 'client',
      entityId: client.recordNumber,
      summary: `Skipped pushing ${client.recordNumber}: GHL_API_KEY not configured.`,
    });
    return { ok: false, error: 'GHL_API_KEY is not configured in server secrets.' };
  }

  const loc = await resolveGhlLocationId();
  if (!loc.locationId) {
    client.ghlSyncStatus = 'Error';
    client.ghlLastError = loc.error;
    addGhlLog(state, {
      direction: 'POST',
      action: triggerLabel,
      status: 'Error',
      entityType: 'client',
      entityId: client.recordNumber,
      summary: `${client.recordNumber} failed: ${loc.error}`,
    });
    return { ok: false, error: loc.error };
  }

  const { firstName, lastName } = splitClientName(client.name);
  const phone = formatPhoneE164(client.countryCode, client.normalizedPhone);
  const tags = Array.from(
    new Set([
      ...client.tags,
      'Emperium COR',
      client.recordNumber,
      `Stage: ${client.pipelineStage}`,
      `Status: ${client.status}`,
      ...(client.projectName ? [`Project: ${client.projectName}`] : []),
    ])
  ).slice(0, 20);

  const payload: Record<string, unknown> = {
    firstName,
    lastName,
    name: client.name,
    phone,
    email: client.email || undefined,
    city: client.city || undefined,
    source: client.leadSource || `Emperium COR (${client.source})`,
    tags,
  };

  let res: GhlHttpResult;
  if (cfg.apiMode === 'v2') {
    payload.locationId = loc.locationId;
    res = await ghlFetch('/contacts/upsert', { method: 'POST', body: payload });
  } else {
    res = await ghlFetch('/v1/contacts/', { method: 'POST', body: payload });
  }

  const now = new Date().toISOString();
  if (!res.ok) {
    client.ghlSyncStatus = 'Error';
    client.ghlLastError = res.errorMessage || 'Sync failed.';
    addGhlLog(state, {
      direction: 'POST',
      action: triggerLabel,
      status: 'Error',
      httpStatus: res.status || undefined,
      entityType: 'client',
      entityId: client.recordNumber,
      summary: `Push ${client.recordNumber} (${client.name}) failed: ${client.ghlLastError}`,
    });
    return { ok: false, httpStatus: res.status || undefined, error: client.ghlLastError };
  }

  const contactObj =
    (res.data.contact as Record<string, unknown> | undefined) || res.data;
  const remoteId =
    typeof contactObj?.id === 'string'
      ? contactObj.id
      : client.ghlContactId || '';

  client.ghlContactId = remoteId || client.ghlContactId;
  client.ghlSyncStatus = 'Synced';
  client.ghlLastSyncedAt = now;
  client.ghlLastError = undefined;

  addGhlLog(state, {
    direction: 'POST',
    action: triggerLabel,
    status: 'Success',
    httpStatus: res.status,
    entityType: 'client',
    entityId: client.recordNumber,
    summary: `Synced ${client.recordNumber} (${client.name}) to GoHighLevel${remoteId ? ` [ID: ${remoteId}]` : ''}.`,
  });

  return { ok: true, ghlContactId: remoteId, httpStatus: res.status };
}

export async function dispatchOutboundWebhook(
  state: DatabaseState,
  eventType: string,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; httpStatus?: number; error?: string }> {
  const rawUrl = state.ghlSettings.outboundWebhookUrl?.trim();
  if (!rawUrl) return { ok: false, error: 'Outbound webhook URL not configured.' };

  const checked = isSafeOutboundWebhookUrl(rawUrl);
  if (!checked.ok || !checked.url) {
    addGhlLog(state, {
      direction: 'WEBHOOK_OUT',
      action: eventType,
      status: 'Error',
      summary: `Blocked unsafe outbound webhook URL: ${checked.error}`,
    });
    return { ok: false, error: checked.error };
  }

  try {
    const res = await fetch(checked.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Emperium-Event': eventType,
      },
      body: JSON.stringify({
        event: eventType,
        sentAt: new Date().toISOString(),
        source: 'Emperium COR',
        ...payload,
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });

    const entityId =
      typeof payload.recordNumber === 'string' ? payload.recordNumber : undefined;

    if (!res.ok) {
      addGhlLog(state, {
        direction: 'WEBHOOK_OUT',
        action: eventType,
        status: 'Error',
        httpStatus: res.status,
        entityType: 'client',
        entityId,
        summary: `Outbound webhook ${eventType} returned HTTP ${res.status}.`,
      });
      return { ok: false, httpStatus: res.status, error: `HTTP ${res.status}` };
    }

    addGhlLog(state, {
      direction: 'WEBHOOK_OUT',
      action: eventType,
      status: 'Success',
      httpStatus: res.status,
      entityType: 'client',
      entityId,
      summary: `Delivered ${eventType}${entityId ? ` (${entityId})` : ''} to outbound webhook.`,
    });
    return { ok: true, httpStatus: res.status };
  } catch (err) {
    const msg = err instanceof Error ? err.message.slice(0, 180) : 'Outbound webhook failed.';
    addGhlLog(state, {
      direction: 'WEBHOOK_OUT',
      action: eventType,
      status: 'Error',
      summary: `Outbound webhook ${eventType} failed: ${msg}`,
    });
    return { ok: false, error: msg };
  }
}

export function buildClientWebhookPayload(client: ClientRecord): Record<string, unknown> {
  return {
    id: client.id,
    recordNumber: client.recordNumber,
    name: client.name,
    phone: formatPhoneE164(client.countryCode, client.normalizedPhone),
    normalizedPhone: client.normalizedPhone,
    email: client.email || '',
    city: client.city,
    budgetRange: client.budgetRange || '',
    propertyType: client.propertyType || '',
    projectName: client.projectName || '',
    ownerName: client.ownerName,
    source: client.source,
    status: client.status,
    pipelineStage: client.pipelineStage,
    bookingValue: client.bookingValue,
    ownershipExpiryDate: client.ownershipExpiryDate,
    tags: client.tags,
    ghlContactId: client.ghlContactId || '',
  };
}

export function extractGhlPipelines(data: Record<string, unknown>): GhlPipelineSummary[] {
  const raw = Array.isArray(data.pipelines) ? data.pipelines : [];
  return raw
    .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
    .map((p) => {
      const stagesRaw = Array.isArray(p.stages) ? p.stages : [];
      return {
        id: String(p.id || ''),
        name: String(p.name || 'Pipeline'),
        stages: stagesRaw
          .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
          .map((s) => ({
            id: String(s.id || ''),
            name: String(s.name || 'Stage'),
            position: typeof s.position === 'number' ? s.position : undefined,
          }))
          .sort((a, b) => (a.position ?? 0) - (b.position ?? 0)),
      };
    });
}
