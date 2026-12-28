import type {
  AnalyticsData,
  AuditLogRecord,
  CheckClientResponse,
  ClientRecord,
  ClientStatus,
  DashboardData,
  DisputeOutcome,
  DisputeRecord,
  DisputeStatus,
  DuplicateAttemptRecord,
  GhlContactPreview,
  GhlPipelineSummary,
  GhlSettings,
  GhlStatusResponse,
  GhlSyncLogRecord,
  InteractionType,
  KycStatus,
  NotificationRecord,
  PipelineStage,
  ProjectRecord,
  PublicUser,
  RegistrySettings,
  SearchLogRecord,
  UnitStatus,
  UserRole,
} from './types';

// Session token held strictly in JS memory (never written to localStorage/sessionStorage).
let memoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;
  constructor(message: string, status: number, data: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function send(
  path: string,
  options: RequestInit,
  headers: Record<string, string>
): Promise<{ status: number; json: Record<string, unknown> }> {
  if (import.meta.env.VITE_DEMO === 'true') {
    const { demoRequest } = await import('./demo/backend');
    const reply = await demoRequest(path, options, headers);
    return { status: reply.status, json: reply.json as Record<string, unknown> };
  }
  const res = await fetch(path, { ...options, headers });
  return { status: res.status, json: await res.json().catch(() => ({})) };
}

async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (memoryToken) {
    headers.Authorization = `Bearer ${memoryToken}`;
  }
  const { status, json } = await send(path, options, headers);
  if (status < 200 || status >= 300) {
    throw new ApiError(
      typeof json.error === 'string' ? json.error : `Request failed (${status})`,
      status,
      json
    );
  }
  return json as T;
}

export const api = {
  // Auth
  authStatus: () =>
    request<{ setupRequired: boolean; companyName: string }>('/api/auth/status'),
  setup: (payload: {
    name: string;
    loginId: string;
    password: string;
    companyName: string;
    email?: string;
    phone?: string;
    seedSample: boolean;
    samplePassword?: string;
  }) =>
    request<{ token: string; user: PublicUser; settings: RegistrySettings }>(
      '/api/auth/setup',
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  login: (loginId: string, password: string) =>
    request<{ token: string; user: PublicUser; settings: RegistrySettings }>(
      '/api/auth/login',
      { method: 'POST', body: JSON.stringify({ loginId, password }) }
    ),
  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  me: () =>
    request<{
      user: PublicUser;
      settings: RegistrySettings;
      unreadNotifications: number;
    }>('/api/auth/me'),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ ok: boolean }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  // Profile & KYC
  updateProfile: (payload: {
    name: string;
    phone: string;
    email: string;
    company: string;
  }) =>
    request<{ user: PublicUser }>('/api/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  submitKyc: (payload: {
    reraNumber: string;
    pan: string;
    address: string;
    bankDetails: string;
  }) =>
    request<{ user: PublicUser }>('/api/profile/kyc', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Dashboard & Analytics
  dashboard: () => request<DashboardData>('/api/dashboard'),
  analytics: () => request<AnalyticsData>('/api/analytics'),

  // Clients
  checkClient: (phone: string) =>
    request<CheckClientResponse>('/api/clients/check', {
      method: 'POST',
      body: JSON.stringify({ phone }),
    }),
  listClients: (params?: {
    search?: string;
    status?: string;
    stage?: string;
    source?: string;
    ownerId?: string;
  }) => {
    const sp = new URLSearchParams();
    if (params?.search) sp.set('search', params.search);
    if (params?.status) sp.set('status', params.status);
    if (params?.stage) sp.set('stage', params.stage);
    if (params?.source) sp.set('source', params.source);
    if (params?.ownerId) sp.set('ownerId', params.ownerId);
    const qs = sp.toString();
    return request<{ clients: ClientRecord[] }>(`/api/clients${qs ? `?${qs}` : ''}`);
  },
  getClient: (id: string) => request<{ client: ClientRecord }>(`/api/clients/${id}`),
  registerClient: (payload: Record<string, unknown>) =>
    request<{ client: ClientRecord }>('/api/clients', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  editClient: (id: string, payload: Record<string, unknown>) =>
    request<{ client: ClientRecord }>(`/api/clients/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  changeClientStatus: (id: string, status: ClientStatus, reason: string) =>
    request<{ client: ClientRecord }>(`/api/clients/${id}/status`, {
      method: 'POST',
      body: JSON.stringify({ status, reason }),
    }),
  changeClientStage: (
    id: string,
    pipelineStage: PipelineStage,
    reason: string,
    bookingValue?: number
  ) =>
    request<{ client: ClientRecord }>(`/api/clients/${id}/stage`, {
      method: 'POST',
      body: JSON.stringify({ pipelineStage, reason, bookingValue }),
    }),
  transferClient: (id: string, newOwnerId: string, reason: string) =>
    request<{ client: ClientRecord }>(`/api/clients/${id}/transfer`, {
      method: 'POST',
      body: JSON.stringify({ newOwnerId, reason }),
    }),
  updateFollowUp: (id: string, nextFollowUpDate: string, reason: string) =>
    request<{ client: ClientRecord }>(`/api/clients/${id}/follow-up`, {
      method: 'POST',
      body: JSON.stringify({ nextFollowUpDate, reason }),
    }),
  addInteraction: (id: string, type: InteractionType, note: string) =>
    request<{ client: ClientRecord }>(`/api/clients/${id}/interactions`, {
      method: 'POST',
      body: JSON.stringify({ type, note }),
    }),
  updateTag: (id: string, tag: string, action: 'add' | 'remove') =>
    request<{ client: ClientRecord }>(`/api/clients/${id}/tags`, {
      method: 'POST',
      body: JSON.stringify({ tag, action }),
    }),
  requestRenewal: (id: string, reason: string) =>
    request<{ client: ClientRecord }>(`/api/clients/${id}/renew-request`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  decideRenewal: (id: string, decision: 'approve' | 'reject', reason: string) =>
    request<{ client: ClientRecord }>(`/api/clients/${id}/renew-decision`, {
      method: 'POST',
      body: JSON.stringify({ decision, reason }),
    }),

  // Disputes
  listDisputes: () => request<{ disputes: DisputeRecord[] }>('/api/disputes'),
  createDispute: (payload: {
    clientId: string;
    note: string;
    evidence?: string;
    claimantId?: string;
    duplicateAttemptId?: string;
  }) =>
    request<{ dispute: DisputeRecord }>('/api/disputes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  addDisputeComment: (id: string, text: string) =>
    request<{ dispute: DisputeRecord }>(`/api/disputes/${id}/comments`, {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),
  updateDisputeStatus: (id: string, status: DisputeStatus, note: string) =>
    request<{ dispute: DisputeRecord }>(`/api/disputes/${id}/status`, {
      method: 'POST',
      body: JSON.stringify({ status, note }),
    }),
  resolveDispute: (id: string, outcome: DisputeOutcome, reason: string) =>
    request<{ dispute: DisputeRecord }>(`/api/disputes/${id}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ outcome, reason }),
    }),

  // Users / Brokers
  listUsers: () => request<{ users: PublicUser[] }>('/api/users'),
  createUser: (payload: {
    name: string;
    loginId: string;
    password: string;
    role: UserRole;
    company?: string;
    phone?: string;
    email?: string;
    reraNumber?: string;
    pan?: string;
  }) =>
    request<{ user: PublicUser }>('/api/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  setUserStatus: (id: string, isActive: boolean) =>
    request<{ user: PublicUser }>(`/api/users/${id}/status`, {
      method: 'POST',
      body: JSON.stringify({ isActive }),
    }),
  resetUserPassword: (id: string, newPassword: string) =>
    request<{ ok: boolean }>(`/api/users/${id}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ newPassword }),
    }),
  reviewKyc: (id: string, status: KycStatus, reason: string) =>
    request<{ user: PublicUser }>(`/api/users/${id}/kyc`, {
      method: 'POST',
      body: JSON.stringify({ status, reason }),
    }),

  // Projects
  listProjects: (search?: string) => {
    const qs = search ? `?search=${encodeURIComponent(search)}` : '';
    return request<{ projects: ProjectRecord[] }>(`/api/projects${qs}`);
  },
  createProject: (payload: Record<string, unknown>) =>
    request<{ project: ProjectRecord }>('/api/projects', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateProject: (id: string, payload: Record<string, unknown>) =>
    request<{ project: ProjectRecord }>(`/api/projects/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteProject: (id: string) =>
    request<{ ok: boolean }>(`/api/projects/${id}`, { method: 'DELETE' }),
  addProjectUnit: (
    projectId: string,
    payload: { unitNumber: string; type: string; status: UnitStatus; price: number }
  ) =>
    request<{ project: ProjectRecord }>(`/api/projects/${projectId}/units`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteProjectUnit: (projectId: string, unitId: string) =>
    request<{ project: ProjectRecord }>(
      `/api/projects/${projectId}/units/${unitId}`,
      { method: 'DELETE' }
    ),

  // Notifications
  listNotifications: () =>
    request<{ notifications: NotificationRecord[]; unreadCount: number }>(
      '/api/notifications'
    ),
  readNotification: (id: string) =>
    request<{ ok: boolean }>(`/api/notifications/${id}/read`, { method: 'POST' }),
  readAllNotifications: () =>
    request<{ ok: boolean }>('/api/notifications/read-all', { method: 'POST' }),
  deleteNotification: (id: string) =>
    request<{ ok: boolean }>(`/api/notifications/${id}`, { method: 'DELETE' }),

  // Logs
  listSearchLogs: () => request<{ logs: SearchLogRecord[] }>('/api/logs/searches'),
  listDuplicateAttempts: (includeCleared = false) =>
    request<{ attempts: DuplicateAttemptRecord[] }>(
      `/api/logs/duplicates?includeCleared=${includeCleared}`
    ),
  listAuditLogs: () => request<{ logs: AuditLogRecord[] }>('/api/logs/audit'),

  // Settings & Export
  getSettings: () => request<{ settings: RegistrySettings }>('/api/settings'),
  updateSettings: (payload: RegistrySettings) =>
    request<{ settings: RegistrySettings }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  exportSnapshot: () => request<Record<string, unknown>>('/api/export/snapshot'),

  // GoHighLevel Integration (Admin)
  ghlStatus: () => request<GhlStatusResponse>('/api/ghl/status'),
  updateGhlSettings: (payload: GhlSettings) =>
    request<{ settings: GhlSettings }>('/api/ghl/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  ghlTestConnection: () =>
    request<{
      ok: boolean;
      httpStatus: number;
      latencyMs: number;
      apiMode: 'v2' | 'v1';
      locationIdResolved: boolean;
      message: string;
    }>('/api/ghl/test', { method: 'POST' }),
  ghlGetContacts: (query?: string, limit = 25) => {
    const sp = new URLSearchParams();
    if (query) sp.set('query', query);
    sp.set('limit', String(limit));
    return request<{ contacts: GhlContactPreview[]; total: number; latencyMs: number }>(
      `/api/ghl/contacts?${sp.toString()}`
    );
  },
  ghlImportContacts: (
    contacts: Array<{
      id: string;
      name: string;
      phone: string;
      email?: string;
      city?: string;
      source?: string;
      tags?: string[];
    }>,
    ownerId?: string
  ) =>
    request<{
      imported: number;
      skipped: number;
      errors: number;
      details: Array<{ name: string; phone: string; result: string; recordNumber?: string }>;
    }>('/api/ghl/import', {
      method: 'POST',
      body: JSON.stringify({ contacts, ownerId }),
    }),
  ghlSyncClient: (clientId: string) =>
    request<{
      ok: boolean;
      client: ClientRecord;
      ghlContactId?: string;
      httpStatus?: number;
      error?: string;
    }>(`/api/ghl/sync-client/${clientId}`, { method: 'POST' }),
  ghlSyncAll: () =>
    request<{
      attempted: number;
      synced: number;
      failed: number;
      results: Array<{ recordNumber: string; name: string; ok: boolean; error?: string }>;
    }>('/api/ghl/sync-all', { method: 'POST' }),
  ghlGetPipelines: () =>
    request<{ pipelines: GhlPipelineSummary[]; latencyMs: number }>('/api/ghl/pipelines'),
  ghlGetLogs: () => request<{ logs: GhlSyncLogRecord[] }>('/api/ghl/logs'),
};
