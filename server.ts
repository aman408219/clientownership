import { config as loadEnv } from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  addAudit,
  addDaysIso,
  addGhlLog,
  addNotification,
  consumeSearchQuota,
  createSession,
  daysUntil,
  deleteSession,
  ensureEnvAdminIfConfigured,
  formatDisputeNumber,
  formatRecordNumber,
  getSession,
  hashPassword,
  isSetupRequired,
  loadDb,
  makeId,
  normalizePhone,
  notifyAdmins,
  revokeUserSessions,
  runExpirySweep,
  safeCompareStrings,
  saveDb,
  seedSampleWorkspace,
  toPublicUser,
  verifyPassword,
  type StoredUser,
} from './server/store';
import {
  buildClientWebhookPayload,
  dispatchOutboundWebhook,
  extractGhlPipelines,
  getGhlConfig,
  ghlFetch,
  isSafeOutboundWebhookUrl,
  resolveDefaultImportOwner,
  resolveGhlLocationId,
  syncClientToGhl,
} from './server/ghl';
import {
  CLIENT_STATUSES,
  DISPUTE_STATUSES,
  INTERACTION_TYPES,
  PIPELINE_STAGES,
  PROJECT_STATUSES,
  PROPERTY_TYPES,
  UNIT_STATUSES,
  type ClientOwnershipSummary,
  type ClientRecord,
  type ClientStatus,
  type DailyTrendPoint,
  type DisputeOutcome,
  type DisputeStatus,
  type GhlContactPreview,
  type InteractionType,
  type KycStatus,
  type PipelineStage,
  type ProjectRecord,
  type ProjectStatus,
  type PropertyType,
  type StageCountPoint,
  type UnitStatus,
  type UserRole,
} from './src/types';

interface AuthedRequest extends Request {
  user?: StoredUser;
  token?: string;
}

// .env.local takes precedence over .env; real environment variables win over both.
loadEnv({ path: ['.env.local', '.env'], quiet: true });

const PORT = Number(process.env.PORT || 3000);

function str(val: unknown, maxLen = 500): string {
  return typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
}

function num(val: unknown, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function isSameDay(aIso: string, bDate: Date): boolean {
  const a = new Date(aIso);
  return (
    a.getFullYear() === bDate.getFullYear() &&
    a.getMonth() === bDate.getMonth() &&
    a.getDate() === bDate.getDate()
  );
}

function buildOwnershipSummary(
  client: ClientRecord,
  currentUserId: string
): ClientOwnershipSummary {
  return {
    clientId: client.id,
    recordNumber: client.recordNumber,
    clientName: client.name,
    normalizedPhone: client.normalizedPhone,
    ownerId: client.ownerId,
    ownerName: client.ownerName,
    ownerRole: client.ownerRole,
    source: client.source,
    status: client.status,
    registeredAt: client.createdAt,
    ownershipExpiryDate: client.ownershipExpiryDate,
    isOwnedByCurrentUser: client.ownerId === currentUserId,
  };
}

function build14DayTrend(clients: ClientRecord[]): DailyTrendPoint[] {
  const points: DailyTrendPoint[] = [];
  const today = new Date();
  for (let i = 13; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const iso = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const count = clients.filter((c) => c.createdAt.slice(0, 10) === iso).length;
    points.push({ date: iso, label, count });
  }
  return points;
}

function buildPipelineCounts(clients: ClientRecord[]): StageCountPoint[] {
  return PIPELINE_STAGES.map((stage) => {
    const matching = clients.filter((c) => c.pipelineStage === stage);
    return {
      stage,
      count: matching.length,
      bookingValue: matching.reduce((acc, c) => acc + (c.bookingValue || 0), 0),
    };
  });
}

function attachProjectCounts(
  projects: ProjectRecord[],
  clients: ClientRecord[]
): ProjectRecord[] {
  return projects.map((p) => {
    const linked = clients.filter((c) => c.projectId === p.id);
    const booked = linked.filter((c) => c.pipelineStage === 'Booked').length;
    const sold = linked.filter((c) => c.pipelineStage === 'Sold').length;
    return {
      ...p,
      linkedClientsCount: linked.length,
      bookedClientsCount: booked,
      soldClientsCount: sold,
    };
  });
}

function extractToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return undefined;
  return header.slice(7).trim();
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const session = getSession(token);
  if (!session) {
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
    return;
  }
  const state = loadDb();
  const user = state.users.find((u) => u.id === session.userId);
  if (!user || !user.isActive) {
    res.status(403).json({ error: 'Account is disabled or unavailable.' });
    return;
  }
  req.user = user;
  req.token = token;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.user || req.user.role !== 'admin') {
    res.status(403).json({ error: 'Administrator access required.' });
    return;
  }
  next();
}

async function createApp() {
  ensureEnvAdminIfConfigured();
  runExpirySweep(loadDb());

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  // --- Auth & Bootstrap ---

  app.get('/api/auth/status', (_req, res) => {
    const state = loadDb();
    res.json({
      setupRequired: isSetupRequired(),
      companyName: state.settings.companyName,
    });
  });

  app.post('/api/auth/setup', (req, res) => {
    if (!isSetupRequired()) {
      res.status(403).json({ error: 'Initial administrator setup is already completed.' });
      return;
    }
    const name = str(req.body?.name, 120);
    const loginId = str(req.body?.loginId, 60).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const companyName = str(req.body?.companyName, 120) || 'Emperium Properties';
    const seedSample = Boolean(req.body?.seedSample);
    const samplePassword =
      typeof req.body?.samplePassword === 'string' && req.body.samplePassword.length >= 6
        ? req.body.samplePassword
        : password;

    if (!name || !loginId || password.length < 8) {
      res.status(400).json({
        error: 'Name, login ID, and a password of at least 8 characters are required.',
      });
      return;
    }
    if (!/^[a-z0-9._-]+$/.test(loginId)) {
      res.status(400).json({
        error: 'Login ID may only contain lowercase letters, numbers, dots, underscores, or hyphens.',
      });
      return;
    }

    const state = loadDb();
    const { hash, salt } = hashPassword(password);
    const now = new Date().toISOString();
    const adminUser: StoredUser = {
      id: makeId('usr'),
      loginId,
      name,
      role: 'admin',
      company: companyName,
      email: str(req.body?.email, 160),
      phone: str(req.body?.phone, 20),
      isActive: true,
      kycStatus: 'Verified',
      kycDetails: {
        reraNumber: '',
        pan: '',
        address: '',
        bankDetails: '',
        history: [],
      },
      passwordHash: hash,
      passwordSalt: salt,
      createdAt: now,
      updatedAt: now,
    };

    state.settings.companyName = companyName;
    state.users.push(adminUser);
    state.initialized = true;
    state.setupCompletedAt = now;

    if (seedSample) {
      seedSampleWorkspace(state, adminUser, samplePassword);
    } else {
      addAudit(
        state,
        { id: adminUser.id, name: adminUser.name, role: 'admin' },
        'WORKSPACE_INITIALIZED',
        'system',
        'cor',
        'Emperium COR initialized.'
      );
    }

    saveDb(state);
    const session = createSession(adminUser.id);
    res.status(201).json({
      token: session.token,
      user: toPublicUser(adminUser),
      settings: state.settings,
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const loginId = str(req.body?.loginId, 60).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!loginId || !password) {
      res.status(400).json({ error: 'Login ID and password are required.' });
      return;
    }
    const state = loadDb();
    const user = state.users.find((u) => u.loginId.toLowerCase() === loginId);
    if (!user) {
      res.status(401).json({ error: 'Invalid login ID or password.' });
      return;
    }
    if (!user.isActive) {
      res.status(403).json({ error: 'This account has been disabled by an administrator.' });
      return;
    }

    // Optional env-configured override for primary admin account
    const envAdminPass = process.env.ADMIN_PASSWORD?.trim();
    const isEnvAdminMatch =
      user.role === 'admin' &&
      user.loginId.toLowerCase() === 'admin' &&
      Boolean(envAdminPass) &&
      safeCompareStrings(password, envAdminPass!);

    if (!isEnvAdminMatch && !verifyPassword(password, user.passwordSalt, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid login ID or password.' });
      return;
    }

    runExpirySweep(state);
    const session = createSession(user.id);
    res.json({
      token: session.token,
      user: toPublicUser(user),
      settings: state.settings,
    });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
    deleteSession(req.token);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    const state = loadDb();
    runExpirySweep(state);
    const unreadNotifications = state.notifications.filter(
      (n) => n.userId === req.user!.id && !n.read
    ).length;
    res.json({
      user: toPublicUser(req.user!),
      settings: state.settings,
      unreadNotifications,
    });
  });

  app.post('/api/auth/change-password', requireAuth, (req: AuthedRequest, res) => {
    const currentPassword =
      typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (newPassword.length < 8) {
      res.status(400).json({ error: 'New password must be at least 8 characters.' });
      return;
    }
    const state = loadDb();
    const user = state.users.find((u) => u.id === req.user!.id);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (!verifyPassword(currentPassword, user.passwordSalt, user.passwordHash)) {
      res.status(400).json({ error: 'Current password is incorrect.' });
      return;
    }
    const { hash, salt } = hashPassword(newPassword);
    user.passwordHash = hash;
    user.passwordSalt = salt;
    user.updatedAt = new Date().toISOString();
    addAudit(
      state,
      { id: user.id, name: user.name, role: user.role },
      'PASSWORD_CHANGED',
      'user',
      user.id,
      `${user.name} updated their password.`
    );
    saveDb(state);
    res.json({ ok: true });
  });

  // --- Profile & KYC Submission ---

  app.put('/api/profile', requireAuth, (req: AuthedRequest, res) => {
    const state = loadDb();
    const user = state.users.find((u) => u.id === req.user!.id);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const name = str(req.body?.name, 120);
    if (name) user.name = name;
    user.phone = str(req.body?.phone, 20);
    user.email = str(req.body?.email, 160);
    user.company = str(req.body?.company, 120);
    user.updatedAt = new Date().toISOString();
    // Sync denormalized owner name on clients
    for (const c of state.clients) {
      if (c.ownerId === user.id) c.ownerName = user.name;
    }
    saveDb(state);
    res.json({ user: toPublicUser(user) });
  });

  app.post('/api/profile/kyc', requireAuth, (req: AuthedRequest, res) => {
    const reraNumber = str(req.body?.reraNumber, 120);
    const pan = str(req.body?.pan, 30).toUpperCase();
    const address = str(req.body?.address, 400);
    const bankDetails = str(req.body?.bankDetails, 300);

    if (!reraNumber || !pan || !address || !bankDetails) {
      res.status(400).json({
        error: 'RERA number, PAN, address, and bank details are all required for KYC submission.',
      });
      return;
    }
    const state = loadDb();
    const user = state.users.find((u) => u.id === req.user!.id);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const now = new Date().toISOString();
    user.kycStatus = 'Pending';
    user.kycDetails = {
      reraNumber,
      pan,
      address,
      bankDetails,
      submittedAt: now,
      history: [
        {
          id: makeId('kych'),
          status: 'Pending',
          reason: 'KYC details submitted for administrative review.',
          actorId: user.id,
          actorName: user.name,
          timestamp: now,
        },
        ...(user.kycDetails.history || []),
      ],
    };
    user.updatedAt = now;
    addAudit(
      state,
      { id: user.id, name: user.name, role: user.role },
      'KYC_SUBMITTED',
      'user',
      user.id,
      `${user.name} submitted KYC details (RERA: ${reraNumber}).`
    );
    notifyAdmins(state, {
      type: 'kyc',
      title: `KYC Review Pending: ${user.name}`,
      message: `${user.name} submitted updated KYC documents for verification.`,
      entityType: 'user',
      entityId: user.id,
    });
    saveDb(state);
    res.json({ user: toPublicUser(user) });
  });

  // --- Dashboard & Analytics ---

  app.get('/api/dashboard', requireAuth, (req: AuthedRequest, res) => {
    const state = loadDb();
    runExpirySweep(state);
    const user = req.user!;
    const today = new Date();
    const todayStr = today.toISOString().slice(0, 10);
    const warnDays = state.settings.expiryWarningDays;

    const scopedClients =
      user.role === 'admin'
        ? state.clients
        : state.clients.filter((c) => c.ownerId === user.id);

    const activeClients = scopedClients.filter((c) => c.status === 'Active').length;
    const expiredClients = scopedClients.filter((c) => c.status === 'Expired').length;
    const deadLeadClients = scopedClients.filter((c) => c.status === 'Dead Lead').length;
    const expiringSoonClients = scopedClients.filter((c) => {
      if (c.status === 'Dead Lead' || c.status === 'Expired') return false;
      const d = daysUntil(c.ownershipExpiryDate);
      return d > 0 && d <= warnDays;
    }).length;

    const searchesToday = state.searchLogs.filter(
      (s) =>
        isSameDay(s.timestamp, today) &&
        (user.role === 'admin' || s.userId === user.id)
    ).length;

    const upcomingFollowUps = scopedClients
      .filter(
        (c) =>
          c.status !== 'Dead Lead' &&
          c.nextFollowUpDate &&
          c.nextFollowUpDate <= todayStr
      )
      .sort((a, b) => (a.nextFollowUpDate || '').localeCompare(b.nextFollowUpDate || ''));

    const sortedRecent = [...scopedClients].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );

    const openDisputes =
      user.role === 'admin'
        ? state.disputes.filter(
            (d) => d.status !== 'Resolved' && d.status !== 'Rejected'
          ).length
        : state.disputes.filter(
            (d) =>
              (d.claimantId === user.id || d.currentOwnerId === user.id) &&
              d.status !== 'Resolved' &&
              d.status !== 'Rejected'
          ).length;

    const activeDuplicateAttempts =
      user.role === 'admin'
        ? state.duplicateAttempts.filter((d) => !d.cleared).length
        : state.duplicateAttempts.filter(
            (d) => !d.cleared && d.attemptingUserId === user.id
          ).length;

    res.json({
      role: user.role,
      stats: {
        totalClients: scopedClients.length,
        activeClients,
        expiredClients,
        expiringSoonClients,
        deadLeadClients,
        searchesToday,
        followUpsDue: upcomingFollowUps.length,
        openDisputes,
        activeDuplicateAttempts,
        pendingKyc:
          user.role === 'admin'
            ? state.users.filter((u) => u.role !== 'admin' && u.kycStatus === 'Pending').length
            : 0,
        pendingRenewals:
          user.role === 'admin'
            ? state.clients.filter((c) => c.renewalRequest?.status === 'Pending').length
            : scopedClients.filter((c) => c.renewalRequest?.status === 'Pending').length,
        totalBrokersAgents:
          user.role === 'admin'
            ? state.users.filter((u) => u.role !== 'admin').length
            : 0,
        totalBookingValue: scopedClients.reduce(
          (sum, c) => sum + (c.bookingValue || 0),
          0
        ),
      },
      mostRecentRegistration: sortedRecent[0] || null,
      trend14Days: build14DayTrend(scopedClients),
      pipelineCounts: buildPipelineCounts(scopedClients),
      recentClients: sortedRecent.slice(0, 6),
      upcomingFollowUps: upcomingFollowUps.slice(0, 6),
    });
  });

  app.get('/api/analytics', requireAuth, requireAdmin, (_req, res) => {
    const state = loadDb();
    runExpirySweep(state);
    const clients = state.clients;

    const leaderboard = state.users
      .filter((u) => u.role !== 'admin')
      .map((u) => {
        const owned = clients.filter((c) => c.ownerId === u.id);
        return {
          userId: u.id,
          name: u.name,
          loginId: u.loginId,
          role: u.role,
          company: u.company,
          kycStatus: u.kycStatus,
          isActive: u.isActive,
          totalRegistrations: owned.length,
          activeClients: owned.filter((c) => c.status === 'Active').length,
          convertedOrSold: owned.filter(
            (c) =>
              c.status === 'Converted' ||
              c.pipelineStage === 'Booked' ||
              c.pipelineStage === 'Sold'
          ).length,
          bookingValue: owned.reduce((sum, c) => sum + (c.bookingValue || 0), 0),
          duplicateAttempts: state.duplicateAttempts.filter(
            (d) => d.attemptingUserId === u.id
          ).length,
          disputesRaised: state.disputes.filter((d) => d.claimantId === u.id).length,
        };
      })
      .sort((a, b) => b.totalRegistrations - a.totalRegistrations);

    const projectStats = state.projects.map((p) => {
      const linked = clients.filter((c) => c.projectId === p.id);
      return {
        projectId: p.id,
        name: p.name,
        city: p.city,
        status: p.status,
        propertyType: p.propertyType,
        linked: linked.length,
        booked: linked.filter((c) => c.pipelineStage === 'Booked').length,
        sold: linked.filter((c) => c.pipelineStage === 'Sold').length,
        totalUnits: p.units.length,
        availableUnits: p.units.filter((u) => u.status === 'Available').length,
      };
    });

    res.json({
      totals: {
        clients: clients.length,
        active: clients.filter((c) => c.status === 'Active').length,
        expired: clients.filter((c) => c.status === 'Expired').length,
        converted: clients.filter(
          (c) =>
            c.status === 'Converted' ||
            c.pipelineStage === 'Booked' ||
            c.pipelineStage === 'Sold'
        ).length,
        deadLeads: clients.filter((c) => c.status === 'Dead Lead').length,
        directCount: clients.filter((c) => c.source === 'Direct').length,
        brokerCount: clients.filter((c) => c.source === 'Broker').length,
        totalBookingValue: clients.reduce((sum, c) => sum + (c.bookingValue || 0), 0),
        disputesTotal: state.disputes.length,
        disputesOpen: state.disputes.filter(
          (d) => d.status !== 'Resolved' && d.status !== 'Rejected'
        ).length,
        disputesResolvedKeep: state.disputes.filter(
          (d) => d.status === 'Resolved' && d.resolutionOutcome === 'Keep'
        ).length,
        disputesResolvedTransfer: state.disputes.filter(
          (d) => d.status === 'Resolved' && d.resolutionOutcome === 'Transfer'
        ).length,
        disputesRejected: state.disputes.filter((d) => d.status === 'Rejected').length,
        duplicatesTotal: state.duplicateAttempts.length,
        duplicatesActive: state.duplicateAttempts.filter((d) => !d.cleared).length,
        searchesTotal: state.searchLogs.length,
      },
      trend14Days: build14DayTrend(clients),
      pipelineCounts: buildPipelineCounts(clients),
      statusCounts: CLIENT_STATUSES.map((status) => ({
        status,
        count: clients.filter((c) => c.status === status).length,
      })),
      leaderboard,
      projectStats,
    });
  });

  // --- Client Check & Registration ---

  app.post('/api/clients/check', requireAuth, (req: AuthedRequest, res) => {
    const state = loadDb();
    runExpirySweep(state);
    const user = req.user!;
    const rawPhone = str(req.body?.phone, 32);
    const normalized = normalizePhone(rawPhone);
    if (!normalized) {
      res.status(400).json({
        error: 'Enter a valid 10-digit mobile number to check the registry.',
      });
      return;
    }

    let usedInMin = 0;
    const limit = state.settings.searchLimitPerMinute;
    if (user.role !== 'admin') {
      const quota = consumeSearchQuota(user.id, limit);
      usedInMin = quota.used;
      if (!quota.allowed) {
        res.status(429).json({
          error: `Search rate limit reached (${limit} checks per minute). Please wait briefly and try again.`,
          searchesUsedInMinute: quota.used,
          searchLimitPerMinute: limit,
        });
        return;
      }
    }

    const match = state.clients.find(
      (c) => c.normalizedPhone === normalized && c.status !== 'Dead Lead'
    );

    const now = new Date().toISOString();
    state.searchLogs.unshift({
      id: makeId('src'),
      phone: rawPhone,
      normalizedPhone: normalized,
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      found: Boolean(match),
      existingClientId: match?.id,
      existingClientRecordNumber: match?.recordNumber,
      timestamp: now,
    });
    if (state.searchLogs.length > 1000) {
      state.searchLogs = state.searchLogs.slice(0, 1000);
    }

    addAudit(
      state,
      { id: user.id, name: user.name, role: user.role },
      'CLIENT_CHECKED',
      'client',
      match?.id || normalized,
      `Searched phone ${normalized} — ${match ? `Found (${match.recordNumber})` : 'Available'}.`
    );
    saveDb(state);

    if (match) {
      res.json({
        available: false,
        normalizedPhone: normalized,
        searchesUsedInMinute: usedInMin,
        searchLimitPerMinute: user.role === 'admin' ? null : limit,
        existing: buildOwnershipSummary(match, user.id),
        message: `Already registered under ${match.ownerName} (${match.source}). New registration is blocked.`,
      });
      return;
    }

    res.json({
      available: true,
      normalizedPhone: normalized,
      searchesUsedInMinute: usedInMin,
      searchLimitPerMinute: user.role === 'admin' ? null : limit,
      message: 'This phone number is available and not registered in the active registry.',
    });
  });

  app.get('/api/clients', requireAuth, (req: AuthedRequest, res) => {
    const state = loadDb();
    runExpirySweep(state);
    const user = req.user!;
    const search = str(req.query.search, 100).toLowerCase();
    const statusFilter = str(req.query.status, 40);
    const stageFilter = str(req.query.stage, 40);
    const sourceFilter = str(req.query.source, 20);
    const ownerFilter = str(req.query.ownerId, 60);

    let list =
      user.role === 'admin'
        ? [...state.clients]
        : state.clients.filter((c) => c.ownerId === user.id);

    if (search) {
      list = list.filter(
        (c) =>
          c.name.toLowerCase().includes(search) ||
          c.normalizedPhone.includes(search) ||
          c.recordNumber.toLowerCase().includes(search) ||
          c.city.toLowerCase().includes(search) ||
          c.ownerName.toLowerCase().includes(search) ||
          (c.projectName || '').toLowerCase().includes(search)
      );
    }
    if (statusFilter && statusFilter !== 'all') {
      list = list.filter((c) => c.status === statusFilter);
    }
    if (stageFilter && stageFilter !== 'all') {
      list = list.filter((c) => c.pipelineStage === stageFilter);
    }
    if (sourceFilter && sourceFilter !== 'all') {
      list = list.filter((c) => c.source === sourceFilter);
    }
    if (user.role === 'admin' && ownerFilter && ownerFilter !== 'all') {
      list = list.filter((c) => c.ownerId === ownerFilter);
    }

    list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ clients: list });
  });

  app.get('/api/clients/:id', requireAuth, (req: AuthedRequest, res) => {
    const state = loadDb();
    runExpirySweep(state);
    const client = state.clients.find((c) => c.id === req.params.id);
    if (!client) {
      res.status(404).json({ error: 'Client record not found.' });
      return;
    }
    if (req.user!.role !== 'admin' && client.ownerId !== req.user!.id) {
      res.status(403).json({ error: 'You may only view details for your own registered clients.' });
      return;
    }
    res.json({ client });
  });

  app.post('/api/clients', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    if (user.role === 'admin') {
      res.status(403).json({
        error:
          'Administrators manage registry records and cannot register clients through the agent/broker registration flow.',
      });
      return;
    }

    const name = str(req.body?.name, 120);
    const rawPhone = str(req.body?.phone, 32);
    const countryCode = str(req.body?.countryCode, 8) || '+91';
    const city = str(req.body?.city, 80);
    const visitDate = str(req.body?.visitDate, 20);
    const visitTime = str(req.body?.visitTime, 20);

    const normalized = normalizePhone(rawPhone);
    if (!name || !normalized || !city || !visitDate || !visitTime) {
      res.status(400).json({
        error: 'Client name, valid 10-digit phone number, city, visit date, and visit time are required.',
      });
      return;
    }

    const state = loadDb();
    runExpirySweep(state);

    // Re-check atomically at registration time (exclude Dead Lead)
    const duplicate = state.clients.find(
      (c) => c.normalizedPhone === normalized && c.status !== 'Dead Lead'
    );
    const now = new Date().toISOString();

    if (duplicate) {
      const attemptId = makeId('dup');
      state.duplicateAttempts.unshift({
        id: attemptId,
        phone: rawPhone,
        normalizedPhone: normalized,
        attemptingUserId: user.id,
        attemptingUserName: user.name,
        attemptingUserRole: user.role,
        existingClientId: duplicate.id,
        existingClientRecordNumber: duplicate.recordNumber,
        existingClientName: duplicate.name,
        existingOwnerId: duplicate.ownerId,
        existingOwnerName: duplicate.ownerName,
        cleared: false,
        timestamp: now,
      });
      addAudit(
        state,
        { id: user.id, name: user.name, role: user.role },
        'DUPLICATE_ATTEMPT',
        'client',
        duplicate.id,
        `${user.name} attempted duplicate registration for ${normalized} (owned by ${duplicate.ownerName}).`
      );
      if (duplicate.ownerId !== user.id) {
        addNotification(state, {
          userId: duplicate.ownerId,
          type: 'duplicate',
          title: `Duplicate Attempt on ${duplicate.recordNumber}`,
          message: `${user.name} attempted to register ${duplicate.name} (${normalized}). Your ownership remains protected.`,
          entityType: 'client',
          entityId: duplicate.id,
        });
      }
      saveDb(state);
      const existingOpenDispute = state.disputes.find(
        (d) =>
          d.clientId === duplicate.id &&
          d.claimantId === user.id &&
          d.status !== 'Resolved' &&
          d.status !== 'Rejected'
      );
      res.status(409).json({
        error: 'Duplicate client detected. Registration has been blocked and logged.',
        existing: buildOwnershipSummary(duplicate, user.id),
        duplicateAttemptId: attemptId,
        openDisputeNumber: existingOpenDispute?.disputeNumber,
      });
      return;
    }

    const requestedStage = str(req.body?.pipelineStage, 40) as PipelineStage;
    const initialStage: PipelineStage = PIPELINE_STAGES.includes(requestedStage)
      ? requestedStage
      : 'Lead';

    const requestedType = str(req.body?.propertyType, 30) as PropertyType;
    const propertyType = PROPERTY_TYPES.includes(requestedType) ? requestedType : '';

    const projectId = str(req.body?.projectId, 60);
    const project = projectId ? state.projects.find((p) => p.id === projectId) : undefined;

    const tagsRaw = Array.isArray(req.body?.tags)
      ? req.body.tags
      : typeof req.body?.tags === 'string'
      ? req.body.tags.split(',')
      : [];
    const tags = tagsRaw
      .map((t: unknown) => str(t, 40))
      .filter(Boolean)
      .slice(0, 12);

    state.clientCounter += 1;
    const recordNumber = formatRecordNumber(state.clientCounter);
    const validityDays = state.settings.ownershipValidityDays;
    const source = user.role === 'agent' ? 'Direct' : 'Broker';

    const altPhoneRaw = str(req.body?.altPhone, 32);

    const newClient: ClientRecord = {
      id: makeId('cli'),
      recordNumber,
      name,
      countryCode,
      phone: normalized,
      normalizedPhone: normalized,
      altCountryCode: str(req.body?.altCountryCode, 8) || '+91',
      altPhone: altPhoneRaw || undefined,
      email: str(req.body?.email, 160) || undefined,
      city,
      budgetRange: str(req.body?.budgetRange, 80) || undefined,
      propertyType,
      leadSource: str(req.body?.leadSource, 80) || (source === 'Direct' ? 'Direct' : 'Broker Network'),
      projectId: project?.id,
      projectName: project?.name,
      propertyInterest: str(req.body?.propertyInterest, 200) || undefined,
      visitDate,
      visitTime,
      notes: str(req.body?.notes, 1000) || undefined,
      tags,
      ownerId: user.id,
      ownerName: user.name,
      ownerRole: user.role,
      source,
      status: 'Active',
      pipelineStage: initialStage,
      bookingValue: 0,
      nextFollowUpDate: str(req.body?.nextFollowUpDate, 20) || undefined,
      createdAt: now,
      updatedAt: now,
      ownershipExpiryDate: addDaysIso(now, validityDays),
      expiryWarningSent: false,
      renewalRequest: null,
      interactions: [],
      history: [
        {
          id: makeId('hst'),
          action: 'Client Registered',
          summary: `First valid registration created by ${user.name} (${source}). Ownership valid for ${validityDays} days.`,
          actorId: user.id,
          actorName: user.name,
          timestamp: now,
        },
      ],
    };

    state.clients.unshift(newClient);
    addAudit(
      state,
      { id: user.id, name: user.name, role: user.role },
      'CLIENT_REGISTERED',
      'client',
      newClient.id,
      `Registered ${recordNumber} (${name}, ${normalized}) under ${user.name} [${source}].`
    );
    addNotification(state, {
      userId: user.id,
      type: 'registration',
      title: `Client Registered: ${recordNumber}`,
      message: `${name} is now registered under your ownership for ${validityDays} days.`,
      entityType: 'client',
      entityId: newClient.id,
    });
    saveDb(state);
    res.status(201).json({ client: newClient });

    // Optional non-blocking GHL auto-sync & outbound webhook
    if (state.ghlSettings.autoSyncOnRegister) {
      void syncClientToGhl(state, newClient, 'Auto Sync (Register)').finally(() => saveDb(state));
    }
    if (state.ghlSettings.outboundWebhookUrl) {
      void dispatchOutboundWebhook(
        state,
        'client.registered',
        buildClientWebhookPayload(newClient)
      ).finally(() => saveDb(state));
    }
  });

  // --- Admin Client Edits / Status / Stage / Transfer ---

  app.put('/api/clients/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const reason = str(req.body?.reason, 400);
    if (!reason) {
      res.status(400).json({ error: 'A reason is required to edit a client record.' });
      return;
    }
    const state = loadDb();
    const client = state.clients.find((c) => c.id === req.params.id);
    if (!client) {
      res.status(404).json({ error: 'Client record not found.' });
      return;
    }
    const admin = req.user!;
    const now = new Date().toISOString();

    if (req.body.phone !== undefined) {
      const normalized = normalizePhone(str(req.body.phone, 32));
      if (!normalized) {
        res.status(400).json({ error: 'Updated phone number must be a valid 10-digit number.' });
        return;
      }
      const conflict = state.clients.find(
        (c) =>
          c.id !== client.id &&
          c.normalizedPhone === normalized &&
          c.status !== 'Dead Lead'
      );
      if (conflict) {
        res.status(409).json({
          error: `Phone number already belongs to ${conflict.recordNumber} (${conflict.name}).`,
        });
        return;
      }
      client.phone = normalized;
      client.normalizedPhone = normalized;
    }

    if (req.body.name !== undefined) client.name = str(req.body.name, 120) || client.name;
    if (req.body.email !== undefined) client.email = str(req.body.email, 160) || undefined;
    if (req.body.altPhone !== undefined) client.altPhone = str(req.body.altPhone, 32) || undefined;
    if (req.body.city !== undefined) client.city = str(req.body.city, 80) || client.city;
    if (req.body.budgetRange !== undefined) client.budgetRange = str(req.body.budgetRange, 80) || undefined;
    if (req.body.propertyType !== undefined) {
      const pt = str(req.body.propertyType, 30) as PropertyType;
      client.propertyType = PROPERTY_TYPES.includes(pt) ? pt : '';
    }
    if (req.body.leadSource !== undefined) client.leadSource = str(req.body.leadSource, 80) || undefined;
    if (req.body.propertyInterest !== undefined)
      client.propertyInterest = str(req.body.propertyInterest, 200) || undefined;
    if (req.body.notes !== undefined) client.notes = str(req.body.notes, 1000) || undefined;
    if (req.body.visitDate !== undefined) client.visitDate = str(req.body.visitDate, 20) || client.visitDate;
    if (req.body.visitTime !== undefined) client.visitTime = str(req.body.visitTime, 20) || client.visitTime;
    if (req.body.bookingValue !== undefined) client.bookingValue = num(req.body.bookingValue, client.bookingValue);
    if (req.body.projectId !== undefined) {
      const pid = str(req.body.projectId, 60);
      const proj = pid ? state.projects.find((p) => p.id === pid) : undefined;
      client.projectId = proj?.id;
      client.projectName = proj?.name;
    }

    client.updatedAt = now;
    client.history.unshift({
      id: makeId('hst'),
      action: 'Record Edited',
      summary: 'Client details updated by administrator.',
      reason,
      actorId: admin.id,
      actorName: admin.name,
      timestamp: now,
    });
    addAudit(
      state,
      { id: admin.id, name: admin.name, role: 'admin' },
      'CLIENT_EDITED',
      'client',
      client.id,
      `Edited ${client.recordNumber}. Reason: ${reason}`
    );
    saveDb(state);
    res.json({ client });

    if (state.ghlSettings.autoSyncOnUpdate) {
      void syncClientToGhl(state, client, 'Auto Sync (Edit)').finally(() => saveDb(state));
    }
    if (state.ghlSettings.outboundWebhookUrl) {
      void dispatchOutboundWebhook(
        state,
        'client.updated',
        buildClientWebhookPayload(client)
      ).finally(() => saveDb(state));
    }
  });

  app.post('/api/clients/:id/status', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const status = str(req.body?.status, 30) as ClientStatus;
    const reason = str(req.body?.reason, 400);
    if (!CLIENT_STATUSES.includes(status)) {
      res.status(400).json({ error: 'Invalid client status.' });
      return;
    }
    if (!reason) {
      res.status(400).json({ error: 'A reason is required to change client status.' });
      return;
    }
    const state = loadDb();
    const client = state.clients.find((c) => c.id === req.params.id);
    if (!client) {
      res.status(404).json({ error: 'Client record not found.' });
      return;
    }
    const prev = client.status;
    const admin = req.user!;
    const now = new Date().toISOString();
    client.status = status;
    client.updatedAt = now;
    client.history.unshift({
      id: makeId('hst'),
      action: 'Status Changed',
      summary: `${prev} → ${status}`,
      reason,
      actorId: admin.id,
      actorName: admin.name,
      timestamp: now,
    });
    addAudit(
      state,
      { id: admin.id, name: admin.name, role: 'admin' },
      'CLIENT_STATUS_CHANGED',
      'client',
      client.id,
      `${client.recordNumber}: ${prev} → ${status}. Reason: ${reason}`
    );
    saveDb(state);
    res.json({ client });

    if (state.ghlSettings.autoSyncOnUpdate) {
      void syncClientToGhl(state, client, 'Auto Sync (Status)').finally(() => saveDb(state));
    }
    if (state.ghlSettings.outboundWebhookUrl) {
      void dispatchOutboundWebhook(
        state,
        'client.status_changed',
        buildClientWebhookPayload(client)
      ).finally(() => saveDb(state));
    }
  });

  app.post('/api/clients/:id/stage', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const stage = str(req.body?.pipelineStage, 30) as PipelineStage;
    const reason = str(req.body?.reason, 400);
    if (!PIPELINE_STAGES.includes(stage)) {
      res.status(400).json({ error: 'Invalid pipeline stage.' });
      return;
    }
    if (!reason) {
      res.status(400).json({ error: 'A reason is required to change pipeline stage.' });
      return;
    }
    const state = loadDb();
    const client = state.clients.find((c) => c.id === req.params.id);
    if (!client) {
      res.status(404).json({ error: 'Client record not found.' });
      return;
    }
    const prev = client.pipelineStage;
    const admin = req.user!;
    const now = new Date().toISOString();
    client.pipelineStage = stage;
    if (req.body?.bookingValue !== undefined) {
      client.bookingValue = num(req.body.bookingValue, client.bookingValue);
    }
    client.updatedAt = now;
    client.history.unshift({
      id: makeId('hst'),
      action: 'Pipeline Stage Changed',
      summary: `${prev} → ${stage}`,
      reason,
      actorId: admin.id,
      actorName: admin.name,
      timestamp: now,
    });
    addAudit(
      state,
      { id: admin.id, name: admin.name, role: 'admin' },
      'PIPELINE_STAGE_CHANGED',
      'client',
      client.id,
      `${client.recordNumber}: ${prev} → ${stage}. Reason: ${reason}`
    );
    saveDb(state);
    res.json({ client });

    if (state.ghlSettings.autoSyncOnUpdate) {
      void syncClientToGhl(state, client, 'Auto Sync (Stage)').finally(() => saveDb(state));
    }
    if (state.ghlSettings.outboundWebhookUrl) {
      void dispatchOutboundWebhook(
        state,
        'client.stage_changed',
        buildClientWebhookPayload(client)
      ).finally(() => saveDb(state));
    }
  });

  app.post('/api/clients/:id/transfer', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const newOwnerId = str(req.body?.newOwnerId, 80);
    const reason = str(req.body?.reason, 400);
    if (!newOwnerId || !reason) {
      res.status(400).json({ error: 'New owner and a mandatory reason are required.' });
      return;
    }
    const state = loadDb();
    const client = state.clients.find((c) => c.id === req.params.id);
    if (!client) {
      res.status(404).json({ error: 'Client record not found.' });
      return;
    }
    const newOwner = state.users.find(
      (u) => u.id === newOwnerId && u.isActive && u.role !== 'admin'
    );
    if (!newOwner) {
      res.status(400).json({
        error: 'Recipient must be an active company agent or external broker.',
      });
      return;
    }
    if (newOwner.id === client.ownerId) {
      res.status(400).json({ error: 'Client already belongs to this user.' });
      return;
    }

    const prevOwnerId = client.ownerId;
    const prevOwnerName = client.ownerName;
    const admin = req.user!;
    const now = new Date().toISOString();

    client.ownerId = newOwner.id;
    client.ownerName = newOwner.name;
    client.ownerRole = newOwner.role;
    client.source = newOwner.role === 'agent' ? 'Direct' : 'Broker';
    client.updatedAt = now;
    client.history.unshift({
      id: makeId('hst'),
      action: 'Ownership Transferred',
      summary: `${prevOwnerName} → ${newOwner.name} (${client.source})`,
      reason,
      actorId: admin.id,
      actorName: admin.name,
      timestamp: now,
    });
    addAudit(
      state,
      { id: admin.id, name: admin.name, role: 'admin' },
      'OWNERSHIP_TRANSFERRED',
      'client',
      client.id,
      `${client.recordNumber} transferred from ${prevOwnerName} to ${newOwner.name}. Reason: ${reason}`
    );
    addNotification(state, {
      userId: prevOwnerId,
      type: 'transfer',
      title: `Ownership Transferred: ${client.recordNumber}`,
      message: `${client.name} was transferred to ${newOwner.name}. Reason: ${reason}`,
      entityType: 'client',
      entityId: client.id,
    });
    addNotification(state, {
      userId: newOwner.id,
      type: 'transfer',
      title: `New Ownership Assigned: ${client.recordNumber}`,
      message: `${client.name} was transferred to you by ${admin.name}. Reason: ${reason}`,
      entityType: 'client',
      entityId: client.id,
    });
    saveDb(state);
    res.json({ client });

    if (state.ghlSettings.autoSyncOnUpdate) {
      void syncClientToGhl(state, client, 'Auto Sync (Transfer)').finally(() => saveDb(state));
    }
    if (state.ghlSettings.outboundWebhookUrl) {
      void dispatchOutboundWebhook(
        state,
        'client.transferred',
        buildClientWebhookPayload(client)
      ).finally(() => saveDb(state));
    }
  });

  // --- Follow-ups, Interactions, Tags ---

  app.post('/api/clients/:id/follow-up', requireAuth, (req: AuthedRequest, res) => {
    const state = loadDb();
    const client = state.clients.find((c) => c.id === req.params.id);
    if (!client) {
      res.status(404).json({ error: 'Client record not found.' });
      return;
    }
    if (req.user!.role !== 'admin' && client.ownerId !== req.user!.id) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const nextDate = str(req.body?.nextFollowUpDate, 20);
    const reason = str(req.body?.reason, 300);
    const now = new Date().toISOString();
    client.nextFollowUpDate = nextDate || undefined;
    client.followUpReason = reason || undefined;
    client.updatedAt = now;
    client.history.unshift({
      id: makeId('hst'),
      action: 'Follow-up Updated',
      summary: nextDate ? `Scheduled for ${nextDate}` : 'Follow-up cleared',
      reason: reason || undefined,
      actorId: req.user!.id,
      actorName: req.user!.name,
      timestamp: now,
    });
    saveDb(state);
    res.json({ client });
  });

  app.post('/api/clients/:id/interactions', requireAuth, (req: AuthedRequest, res) => {
    const state = loadDb();
    const client = state.clients.find((c) => c.id === req.params.id);
    if (!client) {
      res.status(404).json({ error: 'Client record not found.' });
      return;
    }
    if (req.user!.role !== 'admin' && client.ownerId !== req.user!.id) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const type = str(req.body?.type, 30) as InteractionType;
    const note = str(req.body?.note, 1000);
    if (!INTERACTION_TYPES.includes(type) || !note) {
      res.status(400).json({ error: 'Valid interaction type and note are required.' });
      return;
    }
    const now = new Date().toISOString();
    client.interactions.unshift({
      id: makeId('int'),
      type,
      note,
      actorId: req.user!.id,
      actorName: req.user!.name,
      createdAt: now,
    });
    client.updatedAt = now;
    saveDb(state);
    res.status(201).json({ client });
  });

  app.post('/api/clients/:id/tags', requireAuth, (req: AuthedRequest, res) => {
    const state = loadDb();
    const client = state.clients.find((c) => c.id === req.params.id);
    if (!client) {
      res.status(404).json({ error: 'Client record not found.' });
      return;
    }
    if (req.user!.role !== 'admin' && client.ownerId !== req.user!.id) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const tag = str(req.body?.tag, 40);
    const action = req.body?.action === 'remove' ? 'remove' : 'add';
    if (!tag) {
      res.status(400).json({ error: 'Tag cannot be empty.' });
      return;
    }
    if (action === 'remove') {
      client.tags = client.tags.filter((t) => t.toLowerCase() !== tag.toLowerCase());
    } else if (!client.tags.some((t) => t.toLowerCase() === tag.toLowerCase())) {
      if (client.tags.length >= 12) {
        res.status(400).json({ error: 'Maximum of 12 tags per client.' });
        return;
      }
      client.tags.push(tag);
    }
    client.updatedAt = new Date().toISOString();
    saveDb(state);
    res.json({ client });
  });

  // --- Ownership Expiry & Renewals ---

  app.post('/api/clients/:id/renew-request', requireAuth, (req: AuthedRequest, res) => {
    const state = loadDb();
    runExpirySweep(state);
    const client = state.clients.find((c) => c.id === req.params.id);
    if (!client) {
      res.status(404).json({ error: 'Client record not found.' });
      return;
    }
    if (client.ownerId !== req.user!.id) {
      res.status(403).json({ error: 'Only the current owner can request renewal.' });
      return;
    }
    if (client.status === 'Dead Lead') {
      res.status(400).json({ error: 'Dead Lead records cannot be renewed.' });
      return;
    }
    const daysLeft = daysUntil(client.ownershipExpiryDate);
    if (daysLeft > state.settings.renewalWindowDays) {
      res.status(400).json({
        error: `Renewal can only be requested within ${state.settings.renewalWindowDays} days of expiry (${daysLeft} days remaining).`,
      });
      return;
    }
    const reason = str(req.body?.reason, 400);
    if (!reason) {
      res.status(400).json({ error: 'Please provide a reason for requesting renewal.' });
      return;
    }
    const now = new Date().toISOString();
    client.renewalRequest = {
      reason,
      requestedById: req.user!.id,
      requestedByName: req.user!.name,
      requestedAt: now,
      status: 'Pending',
    };
    client.history.unshift({
      id: makeId('hst'),
      action: 'Renewal Requested',
      summary: 'Owner submitted ownership renewal request.',
      reason,
      actorId: req.user!.id,
      actorName: req.user!.name,
      timestamp: now,
    });
    addAudit(
      state,
      { id: req.user!.id, name: req.user!.name, role: req.user!.role },
      'RENEWAL_REQUESTED',
      'client',
      client.id,
      `${req.user!.name} requested renewal for ${client.recordNumber}. Reason: ${reason}`
    );
    notifyAdmins(state, {
      type: 'renewal',
      title: `Renewal Request: ${client.recordNumber}`,
      message: `${req.user!.name} requested ownership renewal for ${client.name}.`,
      entityType: 'client',
      entityId: client.id,
    });
    saveDb(state);
    res.json({ client });
  });

  app.post(
    '/api/clients/:id/renew-decision',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res) => {
      const decision = req.body?.decision === 'approve' ? 'approve' : 'reject';
      const note = str(req.body?.reason, 400);
      const state = loadDb();
      const client = state.clients.find((c) => c.id === req.params.id);
      if (!client || !client.renewalRequest) {
        res.status(404).json({ error: 'Pending renewal request not found.' });
        return;
      }
      const admin = req.user!;
      const now = new Date().toISOString();
      const validity = state.settings.ownershipValidityDays;

      if (decision === 'approve') {
        const currentExp = new Date(client.ownershipExpiryDate);
        const base = currentExp.getTime() > Date.now() ? currentExp : new Date();
        client.ownershipExpiryDate = addDaysIso(base, validity);
        client.expiryWarningSent = false;
        if (client.status === 'Expired') client.status = 'Active';
        client.renewalRequest = null;
        client.updatedAt = now;
        client.history.unshift({
          id: makeId('hst'),
          action: 'Renewal Approved',
          summary: `Ownership extended by ${validity} days to ${new Date(client.ownershipExpiryDate).toLocaleDateString()}.`,
          reason: note || undefined,
          actorId: admin.id,
          actorName: admin.name,
          timestamp: now,
        });
        addAudit(
          state,
          { id: admin.id, name: admin.name, role: 'admin' },
          'RENEWAL_APPROVED',
          'client',
          client.id,
          `Approved renewal for ${client.recordNumber}; new expiry ${client.ownershipExpiryDate}.`
        );
        addNotification(state, {
          userId: client.ownerId,
          type: 'renewal',
          title: `Renewal Approved: ${client.recordNumber}`,
          message: `Your ownership of ${client.name} was extended by ${validity} days.`,
          entityType: 'client',
          entityId: client.id,
        });
      } else {
        client.renewalRequest = null;
        client.updatedAt = now;
        client.history.unshift({
          id: makeId('hst'),
          action: 'Renewal Rejected',
          summary: 'Renewal request rejected by administrator.',
          reason: note || undefined,
          actorId: admin.id,
          actorName: admin.name,
          timestamp: now,
        });
        addAudit(
          state,
          { id: admin.id, name: admin.name, role: 'admin' },
          'RENEWAL_REJECTED',
          'client',
          client.id,
          `Rejected renewal for ${client.recordNumber}. ${note ? `Reason: ${note}` : ''}`
        );
        addNotification(state, {
          userId: client.ownerId,
          type: 'renewal',
          title: `Renewal Rejected: ${client.recordNumber}`,
          message: `Your renewal request for ${client.name} was rejected.${note ? ` Reason: ${note}` : ''}`,
          entityType: 'client',
          entityId: client.id,
        });
      }

      saveDb(state);
      res.json({ client });
    }
  );

  // --- Disputes ---

  app.get('/api/disputes', requireAuth, (req: AuthedRequest, res) => {
    const state = loadDb();
    const user = req.user!;
    const list =
      user.role === 'admin'
        ? state.disputes
        : state.disputes.filter(
            (d) => d.claimantId === user.id || d.currentOwnerId === user.id
          );
    res.json({ disputes: list });
  });

  app.post('/api/disputes', requireAuth, (req: AuthedRequest, res) => {
    const state = loadDb();
    const user = req.user!;
    const clientId = str(req.body?.clientId, 80);
    const note = str(req.body?.note, 1000);
    const evidence = str(req.body?.evidence, 600);
    const duplicateAttemptId = str(req.body?.duplicateAttemptId, 80) || undefined;

    const client = state.clients.find((c) => c.id === clientId);
    if (!client) {
      res.status(404).json({ error: 'Referenced client record not found.' });
      return;
    }

    let claimant: StoredUser | undefined = user;
    if (user.role === 'admin' && req.body?.claimantId) {
      claimant = state.users.find(
        (u) => u.id === str(req.body.claimantId, 80) && u.role !== 'admin'
      );
      if (!claimant) {
        res.status(400).json({ error: 'Valid claimant agent or broker is required.' });
        return;
      }
    }

    if (claimant.id === client.ownerId) {
      res.status(400).json({
        error: 'A user cannot raise a dispute against their own registered client.',
      });
      return;
    }
    if (!note) {
      res.status(400).json({ error: 'Please explain the basis for this ownership dispute.' });
      return;
    }

    const existingActiveDispute = state.disputes.find(
      (d) =>
        d.clientId === client.id &&
        d.claimantId === claimant!.id &&
        d.status !== 'Resolved' &&
        d.status !== 'Rejected'
    );
    if (existingActiveDispute) {
      res.status(409).json({
        error: `An active dispute (${existingActiveDispute.disputeNumber}) already exists for this client and claimant.`,
        dispute: existingActiveDispute,
      });
      return;
    }

    const resolvedDuplicateAttemptId =
      duplicateAttemptId ||
      state.duplicateAttempts.find(
        (dup) =>
          !dup.cleared &&
          dup.existingClientId === client.id &&
          dup.attemptingUserId === claimant!.id
      )?.id;

    state.disputeCounter += 1;
    const now = new Date().toISOString();
    const dispute = {
      id: makeId('dsp'),
      disputeNumber: formatDisputeNumber(state.disputeCounter),
      clientId: client.id,
      clientRecordNumber: client.recordNumber,
      clientName: client.name,
      clientPhone: client.normalizedPhone,
      currentOwnerId: client.ownerId,
      currentOwnerName: client.ownerName,
      claimantId: claimant.id,
      claimantName: claimant.name,
      claimantRole: claimant.role,
      createdById: user.id,
      createdByName: user.name,
      note,
      evidence: evidence || undefined,
      status: 'Open' as DisputeStatus,
      duplicateAttemptId: resolvedDuplicateAttemptId,
      comments: [],
      statusHistory: [
        {
          id: makeId('dsh'),
          status: 'Open' as DisputeStatus,
          note: user.role === 'admin' ? `Created by Admin on behalf of ${claimant.name}.` : 'Dispute opened.',
          actorId: user.id,
          actorName: user.name,
          timestamp: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    state.disputes.unshift(dispute);
    addAudit(
      state,
      { id: user.id, name: user.name, role: user.role },
      'DISPUTE_CREATED',
      'dispute',
      dispute.id,
      `Opened ${dispute.disputeNumber} on ${client.recordNumber} (claimant: ${claimant.name}).`
    );
    addNotification(state, {
      userId: client.ownerId,
      type: 'dispute',
      title: `Dispute Raised: ${dispute.disputeNumber}`,
      message: `${claimant.name} raised an ownership dispute for ${client.recordNumber} (${client.name}).`,
      entityType: 'dispute',
      entityId: dispute.id,
    });
    notifyAdmins(state, {
      type: 'dispute',
      title: `New Dispute: ${dispute.disputeNumber}`,
      message: `${claimant.name} claimed ${client.recordNumber} currently owned by ${client.ownerName}.`,
      entityType: 'dispute',
      entityId: dispute.id,
    });
    saveDb(state);
    res.status(201).json({ dispute });
  });

  app.post('/api/disputes/:id/comments', requireAuth, (req: AuthedRequest, res) => {
    const state = loadDb();
    const dispute = state.disputes.find((d) => d.id === req.params.id);
    if (!dispute) {
      res.status(404).json({ error: 'Dispute not found.' });
      return;
    }
    const user = req.user!;
    if (
      user.role !== 'admin' &&
      dispute.claimantId !== user.id &&
      dispute.currentOwnerId !== user.id
    ) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const text = str(req.body?.text, 800);
    if (!text) {
      res.status(400).json({ error: 'Comment cannot be empty.' });
      return;
    }
    const now = new Date().toISOString();
    dispute.comments.push({
      id: makeId('cmt'),
      authorId: user.id,
      authorName: user.name,
      authorRole: user.role,
      text,
      createdAt: now,
    });
    dispute.updatedAt = now;
    saveDb(state);
    res.status(201).json({ dispute });
  });

  app.post('/api/disputes/:id/status', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const state = loadDb();
    const dispute = state.disputes.find((d) => d.id === req.params.id);
    if (!dispute) {
      res.status(404).json({ error: 'Dispute not found.' });
      return;
    }
    const status = str(req.body?.status, 30) as DisputeStatus;
    const note = str(req.body?.note, 400);
    if (!DISPUTE_STATUSES.includes(status)) {
      res.status(400).json({ error: 'Invalid dispute status.' });
      return;
    }
    if (status === 'Resolved') {
      res.status(400).json({ error: 'Use the Resolve workflow with outcome and reason.' });
      return;
    }
    const admin = req.user!;
    const now = new Date().toISOString();
    dispute.status = status;
    dispute.updatedAt = now;
    dispute.statusHistory.push({
      id: makeId('dsh'),
      status,
      note: note || undefined,
      actorId: admin.id,
      actorName: admin.name,
      timestamp: now,
    });
    if (status === 'Rejected') {
      dispute.resolutionReason = note || 'Rejected by administrator.';
      dispute.resolvedById = admin.id;
      dispute.resolvedByName = admin.name;
      dispute.resolvedAt = now;
      // Remove associated duplicate attempts once dispute is settled
      state.duplicateAttempts = state.duplicateAttempts.filter(
        (dup) =>
          !(
            dup.id === dispute.duplicateAttemptId ||
            (dup.existingClientId === dispute.clientId &&
              dup.attemptingUserId === dispute.claimantId)
          )
      );
      addNotification(state, {
        userId: dispute.claimantId,
        type: 'dispute',
        title: `Dispute Rejected: ${dispute.disputeNumber}`,
        message: `Your dispute on ${dispute.clientRecordNumber} was rejected.${note ? ` Reason: ${note}` : ''}`,
        entityType: 'dispute',
        entityId: dispute.id,
      });
    }
    addAudit(
      state,
      { id: admin.id, name: admin.name, role: 'admin' },
      'DISPUTE_STATUS_CHANGED',
      'dispute',
      dispute.id,
      `${dispute.disputeNumber} set to ${status}.${note ? ` Note: ${note}` : ''}`
    );
    saveDb(state);
    res.json({ dispute });
  });

  app.post('/api/disputes/:id/resolve', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const outcome = str(req.body?.outcome, 20) as DisputeOutcome;
    const reason = str(req.body?.reason, 500);
    if ((outcome !== 'Keep' && outcome !== 'Transfer') || !reason) {
      res.status(400).json({
        error: 'Resolution requires selecting Keep or Transfer and providing a reason.',
      });
      return;
    }
    const state = loadDb();
    const dispute = state.disputes.find((d) => d.id === req.params.id);
    if (!dispute) {
      res.status(404).json({ error: 'Dispute not found.' });
      return;
    }
    const client = state.clients.find((c) => c.id === dispute.clientId);
    const admin = req.user!;
    const now = new Date().toISOString();

    if (outcome === 'Transfer' && client) {
      const claimant = state.users.find((u) => u.id === dispute.claimantId);
      if (claimant) {
        const prevOwnerName = client.ownerName;
        const prevOwnerId = client.ownerId;
        client.ownerId = claimant.id;
        client.ownerName = claimant.name;
        client.ownerRole = claimant.role;
        client.source = claimant.role === 'agent' ? 'Direct' : 'Broker';
        client.updatedAt = now;
        client.history.unshift({
          id: makeId('hst'),
          action: 'Dispute Transfer',
          summary: `Ownership transferred from ${prevOwnerName} to ${claimant.name} via ${dispute.disputeNumber}.`,
          reason,
          actorId: admin.id,
          actorName: admin.name,
          timestamp: now,
        });
        addNotification(state, {
          userId: prevOwnerId,
          type: 'dispute',
          title: `Dispute Settled (Transferred): ${dispute.disputeNumber}`,
          message: `Ownership of ${client.recordNumber} moved to ${claimant.name}. Reason: ${reason}`,
          entityType: 'dispute',
          entityId: dispute.id,
        });
      }
    }

    dispute.status = 'Resolved';
    dispute.resolutionOutcome = outcome;
    dispute.resolutionReason = reason;
    dispute.resolvedById = admin.id;
    dispute.resolvedByName = admin.name;
    dispute.resolvedAt = now;
    dispute.updatedAt = now;
    dispute.statusHistory.push({
      id: makeId('dsh'),
      status: 'Resolved',
      note: `Outcome: ${outcome}. Reason: ${reason}`,
      actorId: admin.id,
      actorName: admin.name,
      timestamp: now,
    });

    // Remove associated duplicate attempts once dispute is resolved
    state.duplicateAttempts = state.duplicateAttempts.filter(
      (dup) =>
        !(
          dup.id === dispute.duplicateAttemptId ||
          (dup.existingClientId === dispute.clientId &&
            dup.attemptingUserId === dispute.claimantId)
        )
    );

    addAudit(
      state,
      { id: admin.id, name: admin.name, role: 'admin' },
      'DISPUTE_RESOLVED',
      'dispute',
      dispute.id,
      `Resolved ${dispute.disputeNumber} with outcome ${outcome}. Reason: ${reason}`
    );
    addNotification(state, {
      userId: dispute.claimantId,
      type: 'dispute',
      title: `Dispute Resolved (${outcome}): ${dispute.disputeNumber}`,
      message:
        outcome === 'Transfer'
          ? `Ownership of ${dispute.clientRecordNumber} has been transferred to you.`
          : `Existing ownership of ${dispute.clientRecordNumber} was retained. Reason: ${reason}`,
      entityType: 'dispute',
      entityId: dispute.id,
    });

    saveDb(state);
    res.json({ dispute });
  });

  // --- Users / Brokers / Agents & KYC Review ---

  app.get('/api/users', requireAuth, (req: AuthedRequest, res) => {
    const state = loadDb();
    if (req.user!.role === 'admin') {
      res.json({ users: state.users.map(toPublicUser) });
      return;
    }
    // Non-admins only see minimal active directory for reference (no KYC/PII)
    res.json({
      users: state.users
        .filter((u) => u.id === req.user!.id)
        .map(toPublicUser),
    });
  });

  app.post('/api/users', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const name = str(req.body?.name, 120);
    const loginId = str(req.body?.loginId, 60).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const role = str(req.body?.role, 20) as UserRole;

    if (!name || !loginId || password.length < 8) {
      res.status(400).json({
        error: 'Name, unique login ID, and password (8+ characters) are required.',
      });
      return;
    }
    if (!['admin', 'agent', 'broker'].includes(role)) {
      res.status(400).json({ error: 'Invalid role.' });
      return;
    }
    if (!/^[a-z0-9._-]+$/.test(loginId)) {
      res.status(400).json({ error: 'Login ID contains invalid characters.' });
      return;
    }

    const state = loadDb();
    if (state.users.some((u) => u.loginId.toLowerCase() === loginId)) {
      res.status(409).json({ error: 'Login ID is already in use.' });
      return;
    }

    const { hash, salt } = hashPassword(password);
    const now = new Date().toISOString();
    const newUser: StoredUser = {
      id: makeId('usr'),
      loginId,
      name,
      role,
      company: str(req.body?.company, 120),
      phone: str(req.body?.phone, 20),
      email: str(req.body?.email, 160),
      isActive: true,
      kycStatus: 'Pending',
      kycDetails: {
        reraNumber: str(req.body?.reraNumber, 120),
        pan: str(req.body?.pan, 30).toUpperCase(),
        address: str(req.body?.address, 400),
        bankDetails: str(req.body?.bankDetails, 300),
        history: [
          {
            id: makeId('kych'),
            status: 'Pending',
            reason: 'Account created with Pending KYC status.',
            actorId: req.user!.id,
            actorName: req.user!.name,
            timestamp: now,
          },
        ],
      },
      passwordHash: hash,
      passwordSalt: salt,
      createdAt: now,
      updatedAt: now,
    };
    state.users.push(newUser);
    addAudit(
      state,
      { id: req.user!.id, name: req.user!.name, role: 'admin' },
      'USER_CREATED',
      'user',
      newUser.id,
      `Created ${role} account ${newUser.name} (${newUser.loginId}).`
    );
    saveDb(state);
    res.status(201).json({ user: toPublicUser(newUser) });
  });

  app.post('/api/users/:id/status', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const state = loadDb();
    const target = state.users.find((u) => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    const isActive = Boolean(req.body?.isActive);
    if (!isActive && target.id === req.user!.id) {
      res.status(400).json({ error: 'Administrators cannot disable their own account.' });
      return;
    }
    target.isActive = isActive;
    target.updatedAt = new Date().toISOString();
    if (!isActive) {
      revokeUserSessions(target.id);
    }
    addAudit(
      state,
      { id: req.user!.id, name: req.user!.name, role: 'admin' },
      isActive ? 'USER_ENABLED' : 'USER_DISABLED',
      'user',
      target.id,
      `${isActive ? 'Enabled' : 'Disabled'} account ${target.name} (${target.loginId}).`
    );
    saveDb(state);
    res.json({ user: toPublicUser(target) });
  });

  app.post(
    '/api/users/:id/reset-password',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res) => {
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
      if (newPassword.length < 8) {
        res.status(400).json({ error: 'Password must be at least 8 characters.' });
        return;
      }
      const state = loadDb();
      const target = state.users.find((u) => u.id === req.params.id);
      if (!target) {
        res.status(404).json({ error: 'Account not found.' });
        return;
      }
      const { hash, salt } = hashPassword(newPassword);
      target.passwordHash = hash;
      target.passwordSalt = salt;
      target.updatedAt = new Date().toISOString();
      revokeUserSessions(target.id);
      addAudit(
        state,
        { id: req.user!.id, name: req.user!.name, role: 'admin' },
        'USER_PASSWORD_RESET',
        'user',
        target.id,
        `Reset password for ${target.name} (${target.loginId}).`
      );
      saveDb(state);
      res.json({ ok: true });
    }
  );

  app.post('/api/users/:id/kyc', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const status = str(req.body?.status, 20) as KycStatus;
    const reason = str(req.body?.reason, 400);
    if (!['Pending', 'Verified', 'Rejected'].includes(status)) {
      res.status(400).json({ error: 'Invalid KYC status.' });
      return;
    }
    const state = loadDb();
    const target = state.users.find((u) => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    const now = new Date().toISOString();
    target.kycStatus = status;
    target.kycDetails = {
      ...target.kycDetails,
      reviewedAt: now,
      reviewedBy: req.user!.name,
      rejectionReason: status === 'Rejected' ? reason || 'Rejected by admin.' : undefined,
      history: [
        {
          id: makeId('kych'),
          status,
          reason: reason || undefined,
          actorId: req.user!.id,
          actorName: req.user!.name,
          timestamp: now,
        },
        ...(target.kycDetails.history || []),
      ],
    };
    target.updatedAt = now;
    addAudit(
      state,
      { id: req.user!.id, name: req.user!.name, role: 'admin' },
      'KYC_REVIEWED',
      'user',
      target.id,
      `Set KYC for ${target.name} to ${status}.${reason ? ` Reason: ${reason}` : ''}`
    );
    addNotification(state, {
      userId: target.id,
      type: 'kyc',
      title: `KYC Status Updated: ${status}`,
      message:
        status === 'Verified'
          ? 'Your broker/agent KYC documents have been verified.'
          : status === 'Rejected'
          ? `Your KYC submission was rejected.${reason ? ` Reason: ${reason}` : ''}`
          : 'Your KYC status has been moved back to Pending review.',
      entityType: 'user',
      entityId: target.id,
    });
    saveDb(state);
    res.json({ user: toPublicUser(target) });
  });

  // --- Projects & Units ---

  app.get('/api/projects', requireAuth, (req: AuthedRequest, res) => {
    const state = loadDb();
    const search = str(req.query.search, 100).toLowerCase();
    let list = state.projects;
    if (search) {
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(search) ||
          p.city.toLowerCase().includes(search) ||
          p.location.toLowerCase().includes(search) ||
          p.propertyType.toLowerCase().includes(search) ||
          p.builderName.toLowerCase().includes(search)
      );
    }
    res.json({ projects: attachProjectCounts(list, state.clients) });
  });

  app.post('/api/projects', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const name = str(req.body?.name, 140);
    const city = str(req.body?.city, 80);
    if (!name || !city) {
      res.status(400).json({ error: 'Project name and city are required.' });
      return;
    }
    const propertyType = str(req.body?.propertyType, 30) as PropertyType;
    const status = str(req.body?.status, 30) as ProjectStatus;
    const now = new Date().toISOString();
    const state = loadDb();
    const project: ProjectRecord = {
      id: makeId('prj'),
      name,
      location: str(req.body?.location, 160),
      city,
      state: str(req.body?.state, 80),
      country: str(req.body?.country, 80) || 'India',
      propertyType: PROPERTY_TYPES.includes(propertyType) ? propertyType : 'Flat',
      status: PROJECT_STATUSES.includes(status) ? status : 'Active',
      facing: str(req.body?.facing, 80),
      priceRange: str(req.body?.priceRange, 80),
      startingPrice: num(req.body?.startingPrice, 0),
      builderName: str(req.body?.builderName, 120),
      builderInfo: str(req.body?.builderInfo, 400),
      reraNumber: str(req.body?.reraNumber, 120),
      description: str(req.body?.description, 1000),
      highlights: str(req.body?.highlights, 400),
      launchDate: str(req.body?.launchDate, 20),
      possessionDate: str(req.body?.possessionDate, 20),
      amenities: Array.isArray(req.body?.amenities)
        ? req.body.amenities.map((a: unknown) => str(a, 50)).filter(Boolean)
        : str(req.body?.amenities, 500)
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
      configurations: Array.isArray(req.body?.configurations)
        ? req.body.configurations.map((a: unknown) => str(a, 80)).filter(Boolean)
        : str(req.body?.configurations, 500)
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
      units: [],
      createdAt: now,
      updatedAt: now,
    };
    state.projects.unshift(project);
    addAudit(
      state,
      { id: req.user!.id, name: req.user!.name, role: 'admin' },
      'PROJECT_CREATED',
      'project',
      project.id,
      `Created project ${project.name} (${project.city}).`
    );
    saveDb(state);
    res.status(201).json({ project: attachProjectCounts([project], state.clients)[0] });
  });

  app.put('/api/projects/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const state = loadDb();
    const project = state.projects.find((p) => p.id === req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    if (req.body.name !== undefined) project.name = str(req.body.name, 140) || project.name;
    if (req.body.location !== undefined) project.location = str(req.body.location, 160);
    if (req.body.city !== undefined) project.city = str(req.body.city, 80) || project.city;
    if (req.body.state !== undefined) project.state = str(req.body.state, 80);
    if (req.body.country !== undefined) project.country = str(req.body.country, 80);
    if (req.body.propertyType !== undefined) {
      const pt = str(req.body.propertyType, 30) as PropertyType;
      if (PROPERTY_TYPES.includes(pt)) project.propertyType = pt;
    }
    if (req.body.status !== undefined) {
      const st = str(req.body.status, 30) as ProjectStatus;
      if (PROJECT_STATUSES.includes(st)) project.status = st;
    }
    if (req.body.facing !== undefined) project.facing = str(req.body.facing, 80);
    if (req.body.priceRange !== undefined) project.priceRange = str(req.body.priceRange, 80);
    if (req.body.startingPrice !== undefined)
      project.startingPrice = num(req.body.startingPrice, project.startingPrice);
    if (req.body.builderName !== undefined) project.builderName = str(req.body.builderName, 120);
    if (req.body.builderInfo !== undefined) project.builderInfo = str(req.body.builderInfo, 400);
    if (req.body.reraNumber !== undefined) project.reraNumber = str(req.body.reraNumber, 120);
    if (req.body.description !== undefined) project.description = str(req.body.description, 1000);
    if (req.body.highlights !== undefined) project.highlights = str(req.body.highlights, 400);
    if (req.body.launchDate !== undefined) project.launchDate = str(req.body.launchDate, 20);
    if (req.body.possessionDate !== undefined)
      project.possessionDate = str(req.body.possessionDate, 20);
    if (req.body.amenities !== undefined) {
      project.amenities = Array.isArray(req.body.amenities)
        ? req.body.amenities.map((a: unknown) => str(a, 50)).filter(Boolean)
        : str(req.body.amenities, 500)
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
    }
    if (req.body.configurations !== undefined) {
      project.configurations = Array.isArray(req.body.configurations)
        ? req.body.configurations.map((a: unknown) => str(a, 80)).filter(Boolean)
        : str(req.body.configurations, 500)
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
    }
    project.updatedAt = new Date().toISOString();
    // Keep client projectName in sync
    for (const c of state.clients) {
      if (c.projectId === project.id) c.projectName = project.name;
    }
    addAudit(
      state,
      { id: req.user!.id, name: req.user!.name, role: 'admin' },
      'PROJECT_UPDATED',
      'project',
      project.id,
      `Updated project ${project.name}.`
    );
    saveDb(state);
    res.json({ project: attachProjectCounts([project], state.clients)[0] });
  });

  app.delete('/api/projects/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const state = loadDb();
    const idx = state.projects.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const [removed] = state.projects.splice(idx, 1);
    for (const c of state.clients) {
      if (c.projectId === removed.id) {
        c.projectId = undefined;
        c.projectName = undefined;
      }
    }
    addAudit(
      state,
      { id: req.user!.id, name: req.user!.name, role: 'admin' },
      'PROJECT_DELETED',
      'project',
      removed.id,
      `Deleted project ${removed.name}.`
    );
    saveDb(state);
    res.json({ ok: true });
  });

  app.post('/api/projects/:id/units', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const state = loadDb();
    const project = state.projects.find((p) => p.id === req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const unitNumber = str(req.body?.unitNumber, 40);
    const type = str(req.body?.type, 60);
    const status = str(req.body?.status, 20) as UnitStatus;
    const price = num(req.body?.price, 0);
    if (!unitNumber || !type) {
      res.status(400).json({ error: 'Unit number and type are required.' });
      return;
    }
    project.units.push({
      id: makeId('unt'),
      unitNumber,
      type,
      status: UNIT_STATUSES.includes(status) ? status : 'Available',
      price,
    });
    project.updatedAt = new Date().toISOString();
    saveDb(state);
    res.status(201).json({ project: attachProjectCounts([project], state.clients)[0] });
  });

  app.delete(
    '/api/projects/:id/units/:unitId',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res) => {
      const state = loadDb();
      const project = state.projects.find((p) => p.id === req.params.id);
      if (!project) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }
      project.units = project.units.filter((u) => u.id !== req.params.unitId);
      project.updatedAt = new Date().toISOString();
      saveDb(state);
      res.json({ project: attachProjectCounts([project], state.clients)[0] });
    }
  );

  // --- Notifications ---

  app.get('/api/notifications', requireAuth, (req: AuthedRequest, res) => {
    const state = loadDb();
    const items = state.notifications.filter((n) => n.userId === req.user!.id);
    res.json({
      notifications: items,
      unreadCount: items.filter((n) => !n.read).length,
    });
  });

  app.post('/api/notifications/read-all', requireAuth, (req: AuthedRequest, res) => {
    const state = loadDb();
    for (const n of state.notifications) {
      if (n.userId === req.user!.id) n.read = true;
    }
    saveDb(state);
    res.json({ ok: true });
  });

  app.post('/api/notifications/:id/read', requireAuth, (req: AuthedRequest, res) => {
    const state = loadDb();
    const n = state.notifications.find(
      (item) => item.id === req.params.id && item.userId === req.user!.id
    );
    if (!n) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    n.read = true;
    saveDb(state);
    res.json({ ok: true });
  });

  app.delete('/api/notifications/:id', requireAuth, (req: AuthedRequest, res) => {
    const state = loadDb();
    state.notifications = state.notifications.filter(
      (item) => !(item.id === req.params.id && item.userId === req.user!.id)
    );
    saveDb(state);
    res.json({ ok: true });
  });

  // --- Logs ---

  app.get('/api/logs/searches', requireAuth, (req: AuthedRequest, res) => {
    const state = loadDb();
    const items =
      req.user!.role === 'admin'
        ? state.searchLogs
        : state.searchLogs.filter((s) => s.userId === req.user!.id);
    res.json({ logs: items });
  });

  app.get('/api/logs/duplicates', requireAuth, (req: AuthedRequest, res) => {
    const state = loadDb();
    const includeCleared = req.query.includeCleared === 'true';
    let items =
      req.user!.role === 'admin'
        ? state.duplicateAttempts
        : state.duplicateAttempts.filter((d) => d.attemptingUserId === req.user!.id);
    if (!includeCleared) {
      items = items.filter((d) => !d.cleared);
    }
    const enriched = items.map((dup) => {
      const openDispute = state.disputes.find(
        (d) =>
          d.status !== 'Resolved' &&
          d.status !== 'Rejected' &&
          (d.duplicateAttemptId === dup.id ||
            (d.clientId === dup.existingClientId &&
              d.claimantId === dup.attemptingUserId))
      );
      return {
        ...dup,
        openDisputeId: openDispute?.id,
        openDisputeNumber: openDispute?.disputeNumber,
      };
    });
    res.json({ attempts: enriched });
  });

  app.get('/api/logs/audit', requireAuth, requireAdmin, (_req, res) => {
    const state = loadDb();
    res.json({ logs: state.auditLogs });
  });

  // --- Settings & Export ---

  app.get('/api/settings', requireAuth, (_req, res) => {
    const state = loadDb();
    res.json({ settings: state.settings });
  });

  app.put('/api/settings', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const state = loadDb();
    const companyName = str(req.body?.companyName, 120);
    const ownershipValidityDays = Math.max(
      7,
      Math.min(3650, Math.round(num(req.body?.ownershipValidityDays, state.settings.ownershipValidityDays)))
    );
    const expiryWarningDays = Math.max(
      1,
      Math.min(60, Math.round(num(req.body?.expiryWarningDays, state.settings.expiryWarningDays)))
    );
    const renewalWindowDays = Math.max(
      1,
      Math.min(60, Math.round(num(req.body?.renewalWindowDays, state.settings.renewalWindowDays)))
    );
    const searchLimitPerMinute = Math.max(
      1,
      Math.min(120, Math.round(num(req.body?.searchLimitPerMinute, state.settings.searchLimitPerMinute)))
    );
    const disputeSlaHours = Math.max(
      1,
      Math.min(720, Math.round(num(req.body?.disputeSlaHours, state.settings.disputeSlaHours)))
    );

    state.settings = {
      companyName: companyName || state.settings.companyName,
      ownershipValidityDays,
      expiryWarningDays,
      renewalWindowDays,
      searchLimitPerMinute,
      disputeSlaHours,
    };
    addAudit(
      state,
      { id: req.user!.id, name: req.user!.name, role: 'admin' },
      'SETTINGS_UPDATED',
      'settings',
      'cor',
      `Validity: ${ownershipValidityDays}d · Warning: ${expiryWarningDays}d · Renewal: ${renewalWindowDays}d · Search limit: ${searchLimitPerMinute}/min · Dispute SLA: ${disputeSlaHours}h.`
    );
    saveDb(state);
    res.json({ settings: state.settings });
  });

  app.get('/api/export/snapshot', requireAuth, requireAdmin, (_req, res) => {
    const state = loadDb();
    res.json({
      exportedAt: new Date().toISOString(),
      settings: state.settings,
      users: state.users.map(toPublicUser),
      projects: state.projects,
      clients: state.clients,
      disputes: state.disputes,
      duplicateAttempts: state.duplicateAttempts,
      searchLogs: state.searchLogs,
      auditLogs: state.auditLogs,
      ghlLogs: state.ghlLogs,
    });
  });

  // --- GoHighLevel (GHL) API v2/v1 Proxy & Inbound Webhook ---

  app.get('/api/ghl/status', requireAuth, requireAdmin, (_req, res) => {
    const state = loadDb();
    const cfg = getGhlConfig();
    const nonDead = state.clients.filter((c) => c.status !== 'Dead Lead');
    const syncedCount = nonDead.filter((c) => c.ghlSyncStatus === 'Synced').length;
    const errorCount = nonDead.filter((c) => c.ghlSyncStatus === 'Error').length;
    const unsyncedCount = nonDead.filter((c) => c.ghlSyncStatus !== 'Synced').length;
    const inboundCount = state.ghlLogs.filter((l) => l.direction === 'WEBHOOK_IN').length;
    const outboundCount = state.ghlLogs.filter(
      (l) => l.direction === 'POST' || l.direction === 'WEBHOOK_OUT'
    ).length;

    res.json({
      apiKeyConfigured: Boolean(cfg.apiKey),
      locationIdConfigured: Boolean(cfg.locationId),
      webhookSecretConfigured: Boolean(cfg.webhookSecret),
      baseUrl: cfg.baseUrl,
      apiMode: cfg.apiMode,
      webhookPath: '/api/webhooks/ghl',
      settings: state.ghlSettings,
      stats: {
        syncedCount,
        unsyncedCount,
        errorCount,
        inboundCount,
        outboundCount,
        totalEvents: state.ghlLogs.length,
      },
    });
  });

  app.put('/api/ghl/settings', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const state = loadDb();
    const outboundRaw = str(req.body?.outboundWebhookUrl, 400);
    const check = isSafeOutboundWebhookUrl(outboundRaw);
    if (!check.ok) {
      res.status(400).json({ error: check.error || 'Invalid outbound webhook URL.' });
      return;
    }

    const defaultImportOwnerId = str(req.body?.defaultImportOwnerId, 80);
    if (defaultImportOwnerId) {
      const ownerExists = state.users.some((u) => u.id === defaultImportOwnerId && u.isActive);
      if (!ownerExists) {
        res.status(400).json({ error: 'Selected default import owner must be an active user.' });
        return;
      }
    }

    state.ghlSettings = {
      autoSyncOnRegister: Boolean(req.body?.autoSyncOnRegister),
      autoSyncOnUpdate: Boolean(req.body?.autoSyncOnUpdate),
      outboundWebhookUrl: check.url || '',
      defaultImportOwnerId,
    };

    addAudit(
      state,
      { id: req.user!.id, name: req.user!.name, role: 'admin' },
      'GHL_SETTINGS_UPDATED',
      'integration',
      'ghl',
      `Auto-register: ${state.ghlSettings.autoSyncOnRegister ? 'ON' : 'OFF'} · Auto-update: ${state.ghlSettings.autoSyncOnUpdate ? 'ON' : 'OFF'} · Outbound webhook: ${state.ghlSettings.outboundWebhookUrl ? 'Configured' : 'Off'}.`
    );
    saveDb(state);
    res.json({ settings: state.ghlSettings });
  });

  app.post('/api/ghl/test', requireAuth, requireAdmin, async (_req, res) => {
    const state = loadDb();
    const cfg = getGhlConfig();
    if (!cfg.apiKey) {
      res.status(400).json({
        error: 'GHL_API_KEY is not configured. Add it in Settings -> Secrets and retry.',
      });
      return;
    }

    const loc = await resolveGhlLocationId();
    let probe;
    if (cfg.apiMode === 'v1') {
      probe = await ghlFetch('/v1/contacts/?limit=1');
    } else if (loc.locationId) {
      probe = await ghlFetch(`/contacts/?locationId=${encodeURIComponent(loc.locationId)}&limit=1`);
    } else {
      addGhlLog(state, {
        direction: 'GET',
        action: 'Connection Test',
        status: 'Error',
        summary: loc.error || 'GHL_LOCATION_ID required for API v2.',
      });
      saveDb(state);
      res.status(400).json({ error: loc.error });
      return;
    }

    addGhlLog(state, {
      direction: 'GET',
      action: 'Connection Test',
      status: probe.ok ? 'Success' : 'Error',
      httpStatus: probe.status || undefined,
      summary: probe.ok
        ? `Connected to GoHighLevel (${cfg.apiMode.toUpperCase()}) in ${probe.latencyMs}ms.`
        : `Connection failed: ${probe.errorMessage}`,
    });
    saveDb(state);

    res.status(probe.ok ? 200 : 502).json({
      ok: probe.ok,
      httpStatus: probe.status,
      latencyMs: probe.latencyMs,
      apiMode: cfg.apiMode,
      locationIdResolved: Boolean(loc.locationId),
      message: probe.ok
        ? `Connected successfully to GoHighLevel (${cfg.apiMode.toUpperCase()}) in ${probe.latencyMs}ms.`
        : probe.errorMessage || 'Connection failed.',
    });
  });

  app.get('/api/ghl/contacts', requireAuth, requireAdmin, async (req, res) => {
    const state = loadDb();
    const cfg = getGhlConfig();
    if (!cfg.apiKey) {
      res.status(400).json({ error: 'GHL_API_KEY is not configured in server secrets.' });
      return;
    }

    const query = str(req.query.query, 100);
    const limit = Math.min(Math.max(Math.round(num(req.query.limit, 25)), 1), 100);

    const loc = await resolveGhlLocationId();
    if (!loc.locationId) {
      res.status(400).json({ error: loc.error });
      return;
    }

    const sp = new URLSearchParams();
    sp.set('limit', String(limit));
    if (query) sp.set('query', query);
    let pathStr = '';
    if (cfg.apiMode === 'v2') {
      sp.set('locationId', loc.locationId);
      pathStr = `/contacts/?${sp.toString()}`;
    } else {
      pathStr = `/v1/contacts/?${sp.toString()}`;
    }

    const result = await ghlFetch(pathStr);
    if (!result.ok) {
      addGhlLog(state, {
        direction: 'GET',
        action: 'Fetch Contacts',
        status: 'Error',
        httpStatus: result.status || undefined,
        summary: `Failed to fetch GHL contacts: ${result.errorMessage}`,
      });
      saveDb(state);
      res.status(502).json({ error: result.errorMessage || 'Unable to fetch contacts from GoHighLevel.' });
      return;
    }

    const rawContacts = Array.isArray(result.data.contacts) ? result.data.contacts : [];
    const contacts: GhlContactPreview[] = rawContacts
      .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
      .map((c) => {
        const firstName = str(c.firstName, 60);
        const lastName = str(c.lastName, 60);
        const fullName =
          str(c.contactName, 120) ||
          str(c.name, 120) ||
          [firstName, lastName].filter(Boolean).join(' ') ||
          str(c.email, 120) ||
          'Unnamed Contact';
        const phoneRaw = str(c.phone, 32);
        const normalizedPhone = normalizePhone(phoneRaw);
        const matched = normalizedPhone
          ? state.clients.find(
              (cli) => cli.normalizedPhone === normalizedPhone && cli.status !== 'Dead Lead'
            ) || state.clients.find((cli) => cli.normalizedPhone === normalizedPhone)
          : undefined;
        const matchedByGhlId =
          !matched && typeof c.id === 'string' && c.id
            ? state.clients.find((cli) => cli.ghlContactId === c.id)
            : undefined;
        const hit = matched || matchedByGhlId;

        return {
          id: str(c.id, 100),
          name: fullName,
          firstName: firstName || undefined,
          lastName: lastName || undefined,
          email: str(c.email, 160) || undefined,
          phone: phoneRaw,
          normalizedPhone,
          city: str(c.city, 80) || undefined,
          source: str(c.source, 80) || undefined,
          tags: Array.isArray(c.tags)
            ? c.tags.map((t) => str(t, 40)).filter(Boolean).slice(0, 12)
            : [],
          dateAdded: str(c.dateAdded, 40) || str(c.createdAt, 40) || undefined,
          alreadyInCor: Boolean(hit && hit.status !== 'Dead Lead'),
          matchedClientId: hit?.id,
          matchedClientRecordNumber: hit?.recordNumber,
          matchedStatus: hit?.status,
          matchedOwnerName: hit?.ownerName,
          isDeadLead: hit ? hit.status === 'Dead Lead' : false,
        };
      });

    const meta = (result.data.meta as Record<string, unknown> | undefined) || {};
    const total = typeof meta.total === 'number' ? meta.total : contacts.length;

    addGhlLog(state, {
      direction: 'GET',
      action: 'Fetch Contacts',
      status: 'Success',
      httpStatus: result.status,
      summary: `Fetched ${contacts.length} contact(s) from GoHighLevel${query ? ` matching "${query}"` : ''}.`,
    });
    saveDb(state);

    res.json({ contacts, total, latencyMs: result.latencyMs });
  });

  app.post('/api/ghl/import', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const state = loadDb();
    const list = Array.isArray(req.body?.contacts) ? req.body.contacts : [];
    if (list.length === 0) {
      res.status(400).json({ error: 'Select at least one contact to import.' });
      return;
    }

    const requestedOwnerId = str(req.body?.ownerId, 80);
    const owner = requestedOwnerId
      ? state.users.find((u) => u.id === requestedOwnerId && u.isActive)
      : resolveDefaultImportOwner(state);

    if (!owner) {
      res.status(400).json({ error: 'No active owner found to assign imported contacts.' });
      return;
    }

    const admin = req.user!;
    const now = new Date().toISOString();
    const validityDays = state.settings.ownershipValidityDays;
    const expiryIso = addDaysIso(now, validityDays);

    let imported = 0;
    let skipped = 0;
    let errors = 0;
    const details: Array<{ name: string; phone: string; result: string; recordNumber?: string }> = [];

    for (const raw of list.slice(0, 100)) {
      if (!raw || typeof raw !== 'object') {
        errors += 1;
        continue;
      }
      const item = raw as Record<string, unknown>;
      const name = str(item.name, 120) || 'GHL Lead';
      const rawPhone = str(item.phone, 32);
      const normalized = normalizePhone(rawPhone);
      if (!normalized) {
        errors += 1;
        details.push({ name, phone: rawPhone || '—', result: 'Invalid 10-digit phone' });
        continue;
      }

      const duplicate = state.clients.find(
        (c) => c.normalizedPhone === normalized && c.status !== 'Dead Lead'
      );
      if (duplicate) {
        skipped += 1;
        details.push({
          name,
          phone: normalized,
          result: `Skipped (already owned as ${duplicate.recordNumber})`,
          recordNumber: duplicate.recordNumber,
        });
        continue;
      }

      state.clientCounter += 1;
      const recordNumber = formatRecordNumber(state.clientCounter);
      const ghlContactId = str(item.id, 100) || undefined;
      const sourceLabel = owner.role === 'broker' ? 'Broker' : 'Direct';
      const newClient: ClientRecord = {
        id: makeId('cli'),
        recordNumber,
        name,
        countryCode: '+91',
        phone: normalized,
        normalizedPhone: normalized,
        email: str(item.email, 160) || undefined,
        city: str(item.city, 80) || 'Not Specified',
        leadSource: str(item.source, 80) || 'GoHighLevel Import',
        visitDate: now.slice(0, 10),
        visitTime: now.slice(11, 16),
        notes: 'Imported from GoHighLevel contacts.',
        tags: Array.isArray(item.tags)
          ? Array.from(new Set(['GHL', ...item.tags.map((t) => str(t, 40)).filter(Boolean)])).slice(0, 12)
          : ['GHL'],
        ownerId: owner.id,
        ownerName: owner.name,
        ownerRole: owner.role,
        source: sourceLabel,
        status: 'Active',
        pipelineStage: 'Lead',
        bookingValue: 0,
        createdAt: now,
        updatedAt: now,
        ownershipExpiryDate: expiryIso,
        expiryWarningSent: false,
        renewalRequest: null,
        interactions: [],
        history: [
          {
            id: makeId('hst'),
            action: 'Imported from GoHighLevel',
            summary: `Imported by ${admin.name} and assigned to ${owner.name} (${sourceLabel}).`,
            actorId: admin.id,
            actorName: admin.name,
            timestamp: now,
          },
        ],
        ghlContactId,
        ghlSyncStatus: 'Synced',
        ghlLastSyncedAt: now,
      };
      state.clients.unshift(newClient);
      imported += 1;
      details.push({ name, phone: normalized, result: 'Imported', recordNumber });
    }

    addGhlLog(state, {
      direction: 'GET',
      action: 'Import Contacts',
      status: imported > 0 ? 'Success' : 'Skipped',
      summary: `GHL import complete: ${imported} imported, ${skipped} skipped (duplicate), ${errors} invalid phone.`,
    });
    if (imported > 0) {
      addAudit(
        state,
        { id: admin.id, name: admin.name, role: 'admin' },
        'GHL_CONTACTS_IMPORTED',
        'integration',
        'ghl',
        `Imported ${imported} contact(s) from GoHighLevel under ${owner.name}.`
      );
    }
    saveDb(state);
    res.json({ imported, skipped, errors, details });
  });

  app.post('/api/ghl/sync-client/:id', requireAuth, requireAdmin, async (req, res) => {
    const state = loadDb();
    const client = state.clients.find((c) => c.id === req.params.id);
    if (!client) {
      res.status(404).json({ error: 'Client record not found.' });
      return;
    }

    const result = await syncClientToGhl(state, client, 'Manual Push (POST)');
    saveDb(state);
    res.status(result.ok ? 200 : 502).json({
      ...result,
      client,
    });
  });

  app.post('/api/ghl/sync-all', requireAuth, requireAdmin, async (_req, res) => {
    const state = loadDb();
    const cfg = getGhlConfig();
    if (!cfg.apiKey) {
      res.status(400).json({ error: 'GHL_API_KEY is not configured in server secrets.' });
      return;
    }

    const candidates = state.clients
      .filter((c) => c.status !== 'Dead Lead' && c.ghlSyncStatus !== 'Synced')
      .slice(0, 25);

    let synced = 0;
    let failed = 0;
    const results: Array<{ recordNumber: string; name: string; ok: boolean; error?: string }> = [];

    for (const client of candidates) {
      const outcome = await syncClientToGhl(state, client, 'Bulk Push (POST)');
      if (outcome.ok) synced += 1;
      else failed += 1;
      results.push({
        recordNumber: client.recordNumber,
        name: client.name,
        ok: outcome.ok,
        error: outcome.error,
      });
    }

    saveDb(state);
    res.json({
      attempted: candidates.length,
      synced,
      failed,
      results,
    });
  });

  app.get('/api/ghl/pipelines', requireAuth, requireAdmin, async (_req, res) => {
    const state = loadDb();
    const cfg = getGhlConfig();
    if (!cfg.apiKey) {
      res.status(400).json({ error: 'GHL_API_KEY is not configured in server secrets.' });
      return;
    }

    const loc = await resolveGhlLocationId();
    if (!loc.locationId) {
      res.status(400).json({ error: loc.error });
      return;
    }

    const pathStr =
      cfg.apiMode === 'v2'
        ? `/opportunities/pipelines?locationId=${encodeURIComponent(loc.locationId)}`
        : '/v1/pipelines/';

    const result = await ghlFetch(pathStr);
    if (!result.ok) {
      addGhlLog(state, {
        direction: 'GET',
        action: 'Fetch Pipelines',
        status: 'Error',
        httpStatus: result.status || undefined,
        summary: `Failed to fetch pipelines: ${result.errorMessage}`,
      });
      saveDb(state);
      res.status(502).json({ error: result.errorMessage || 'Unable to fetch pipelines from GoHighLevel.' });
      return;
    }

    const pipelines = extractGhlPipelines(result.data);
    addGhlLog(state, {
      direction: 'GET',
      action: 'Fetch Pipelines',
      status: 'Success',
      httpStatus: result.status,
      summary: `Fetched ${pipelines.length} pipeline(s) from GoHighLevel.`,
    });
    saveDb(state);
    res.json({ pipelines, latencyMs: result.latencyMs });
  });

  app.get('/api/ghl/logs', requireAuth, requireAdmin, (_req, res) => {
    const state = loadDb();
    res.json({ logs: state.ghlLogs });
  });

  // --- Inbound GoHighLevel Webhook (verified by X-Webhook-Secret or Bearer token) ---

  app.post('/api/webhooks/ghl', (req, res) => {
    const state = loadDb();
    const cfg = getGhlConfig();
    if (!cfg.webhookSecret) {
      addGhlLog(state, {
        direction: 'WEBHOOK_IN',
        action: 'Webhook Rejected',
        status: 'Error',
        httpStatus: 503,
        summary: 'Rejected inbound webhook because GHL_WEBHOOK_SECRET is not configured.',
      });
      saveDb(state);
      res.status(503).json({
        error: 'GHL_WEBHOOK_SECRET is not configured on the server.',
      });
      return;
    }

    const headerSecret = str(req.headers['x-webhook-secret'], 256);
    const bearerSecret = extractToken(req) || '';
    const provided = headerSecret || bearerSecret;
    if (!provided || !safeCompareStrings(provided, cfg.webhookSecret)) {
      addGhlLog(state, {
        direction: 'WEBHOOK_IN',
        action: 'Webhook Unauthorized',
        status: 'Error',
        httpStatus: 401,
        summary: 'Rejected inbound webhook with missing or invalid secret.',
      });
      saveDb(state);
      res.status(401).json({ error: 'Invalid webhook secret.' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const contact =
      (body.contact && typeof body.contact === 'object' ? body.contact : body) as Record<
        string,
        unknown
      >;
    const customData =
      (body.customData && typeof body.customData === 'object' ? body.customData : {}) as Record<
        string,
        unknown
      >;

    const rawPhone =
      str(contact.phone, 32) ||
      str(body.phone, 32) ||
      str(customData.phone, 32);
    const normalized = normalizePhone(rawPhone);
    if (!normalized) {
      addGhlLog(state, {
        direction: 'WEBHOOK_IN',
        action: 'Inbound Lead Ignored',
        status: 'Skipped',
        httpStatus: 400,
        summary: `Inbound webhook missing valid 10-digit phone (received: "${rawPhone || 'empty'}").`,
      });
      saveDb(state);
      res.status(400).json({ error: 'Webhook payload must include a valid 10-digit phone number.' });
      return;
    }

    const firstName = str(contact.firstName || contact.first_name || body.first_name, 60);
    const lastName = str(contact.lastName || contact.last_name || body.last_name, 60);
    const name =
      str(contact.name, 120) ||
      str(contact.full_name, 120) ||
      str(body.full_name, 120) ||
      [firstName, lastName].filter(Boolean).join(' ') ||
      str(customData.name, 120) ||
      'GHL Webhook Lead';
    const email = str(contact.email || body.email || customData.email, 160) || undefined;
    const city = str(contact.city || body.city || customData.city, 80) || 'Not Specified';
    const ghlContactId =
      str(contact.id || contact.contact_id || body.contact_id || body.contactId, 100) || undefined;
    const eventName = str(body.type || body.event || customData.event, 80) || 'Contact Webhook';
    const tagsRaw = contact.tags || body.tags;
    const incomingTags = Array.isArray(tagsRaw)
      ? tagsRaw.map((t) => str(t, 40)).filter(Boolean)
      : typeof tagsRaw === 'string'
      ? tagsRaw.split(',').map((t) => t.trim().slice(0, 40)).filter(Boolean)
      : [];

    const now = new Date().toISOString();
    const existing = state.clients.find(
      (c) => c.normalizedPhone === normalized && c.status !== 'Dead Lead'
    );

    if (existing) {
      if (email && !existing.email) existing.email = email;
      if (city !== 'Not Specified' && existing.city === 'Not Specified') existing.city = city;
      if (ghlContactId) existing.ghlContactId = ghlContactId;
      existing.ghlSyncStatus = 'Synced';
      existing.ghlLastSyncedAt = now;
      if (incomingTags.length > 0) {
        existing.tags = Array.from(new Set([...existing.tags, ...incomingTags])).slice(0, 15);
      }
      existing.updatedAt = now;
      existing.history.unshift({
        id: makeId('hst'),
        action: 'Updated via GHL Webhook',
        summary: `Inbound webhook event "${eventName}" matched ${existing.recordNumber} (${existing.ownerName} retained ownership).`,
        actorId: 'ghl_webhook',
        actorName: 'GoHighLevel Webhook',
        timestamp: now,
      });

      addGhlLog(state, {
        direction: 'WEBHOOK_IN',
        action: eventName,
        status: 'Success',
        httpStatus: 200,
        entityType: 'client',
        entityId: existing.recordNumber,
        summary: `Matched existing ${existing.recordNumber} (${existing.name}) — owner preserved, contact synced.`,
      });
      notifyAdmins(state, {
        type: 'system',
        title: `GHL Webhook Matched ${existing.recordNumber}`,
        message: `${name} (${normalized}) updated via GoHighLevel webhook; ownership stays with ${existing.ownerName}.`,
        entityType: 'client',
        entityId: existing.id,
      });
      saveDb(state);
      res.json({
        ok: true,
        action: 'updated',
        recordNumber: existing.recordNumber,
        ownerName: existing.ownerName,
      });
      return;
    }

    const owner = resolveDefaultImportOwner(state);
    if (!owner) {
      res.status(503).json({ error: 'No active workspace owner configured yet.' });
      return;
    }

    state.clientCounter += 1;
    const recordNumber = formatRecordNumber(state.clientCounter);
    const sourceLabel = owner.role === 'broker' ? 'Broker' : 'Direct';
    const validityDays = state.settings.ownershipValidityDays;

    const newClient: ClientRecord = {
      id: makeId('cli'),
      recordNumber,
      name,
      countryCode: '+91',
      phone: normalized,
      normalizedPhone: normalized,
      email,
      city,
      leadSource: str(contact.source || body.source, 80) || 'GoHighLevel Webhook',
      budgetRange: str(customData.budget || customData.budgetRange, 80) || undefined,
      propertyInterest: str(customData.propertyInterest || customData.project, 160) || undefined,
      visitDate: now.slice(0, 10),
      visitTime: now.slice(11, 16),
      notes: str(customData.notes || body.notes, 500) || 'Created automatically via GoHighLevel inbound webhook.',
      tags: Array.from(new Set(['GHL Webhook', ...incomingTags])).slice(0, 15),
      ownerId: owner.id,
      ownerName: owner.name,
      ownerRole: owner.role,
      source: sourceLabel,
      status: 'Active',
      pipelineStage: 'Lead',
      bookingValue: 0,
      createdAt: now,
      updatedAt: now,
      ownershipExpiryDate: addDaysIso(now, validityDays),
      expiryWarningSent: false,
      renewalRequest: null,
      interactions: [],
      history: [
        {
          id: makeId('hst'),
          action: 'Created via GHL Webhook',
          summary: `Inbound webhook "${eventName}" registered ${recordNumber} under ${owner.name} (${sourceLabel}).`,
          actorId: 'ghl_webhook',
          actorName: 'GoHighLevel Webhook',
          timestamp: now,
        },
      ],
      ghlContactId,
      ghlSyncStatus: 'Synced',
      ghlLastSyncedAt: now,
    };

    state.clients.unshift(newClient);
    addGhlLog(state, {
      direction: 'WEBHOOK_IN',
      action: eventName,
      status: 'Success',
      httpStatus: 201,
      entityType: 'client',
      entityId: recordNumber,
      summary: `Created ${recordNumber} (${name}, ${normalized}) via GoHighLevel webhook under ${owner.name}.`,
    });
    addAudit(
      state,
      { id: 'ghl_webhook', name: 'GoHighLevel Webhook', role: 'admin' },
      'GHL_WEBHOOK_CREATED_CLIENT',
      'client',
      newClient.id,
      `Created ${recordNumber} (${name}, ${normalized}) via inbound webhook.`
    );
    notifyAdmins(state, {
      type: 'registration',
      title: `New GHL Lead: ${recordNumber}`,
      message: `${name} (${normalized}) created from GoHighLevel webhook and assigned to ${owner.name}.`,
      entityType: 'client',
      entityId: newClient.id,
    });
    saveDb(state);
    res.status(201).json({
      ok: true,
      action: 'created',
      recordNumber,
      clientId: newClient.id,
    });
  });

  // --- Serve Vite in dev / dist in production ---

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (req, res) => {
        if (req.path.startsWith('/api/')) {
          res.status(404).json({ error: 'API route not found.' });
          return;
        }
        res.sendFile(path.resolve(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Emperium COR server listening on http://localhost:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
