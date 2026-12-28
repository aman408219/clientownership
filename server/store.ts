import { AsyncLocalStorage } from 'async_hooks';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  AuditLogRecord,
  ClientRecord,
  DisputeRecord,
  DuplicateAttemptRecord,
  GhlSettings,
  GhlSyncLogRecord,
  KycStatus,
  NotificationRecord,
  ProjectRecord,
  PublicUser,
  RegistrySettings,
  SearchLogRecord,
  UserRole,
} from '../src/types';

export interface StoredUser extends PublicUser {
  passwordHash: string;
  passwordSalt: string;
}

export interface DatabaseState {
  initialized: boolean;
  setupCompletedAt: string | null;
  clientCounter: number;
  disputeCounter: number;
  settings: RegistrySettings;
  users: StoredUser[];
  clients: ClientRecord[];
  disputes: DisputeRecord[];
  duplicateAttempts: DuplicateAttemptRecord[];
  searchLogs: SearchLogRecord[];
  auditLogs: AuditLogRecord[];
  notifications: NotificationRecord[];
  projects: ProjectRecord[];
  ghlSettings: GhlSettings;
  ghlLogs: GhlSyncLogRecord[];
}

export interface SessionEntry {
  userId: string;
  createdAt: number;
  expiresAt: number;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'cor-registry.json');
const TEMP_PATH = path.resolve(DATA_DIR, 'cor-registry.json.tmp');

const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

/** Everything that must survive between requests. */
export interface PersistedDocument {
  db: DatabaseState;
  sessions: Array<[string, SessionEntry]>;
  searches: Array<[string, number[]]>;
}

/**
 * State owned by a single request when running on a database (see database.ts).
 * Without it, the module-level state and the JSON file are used.
 */
export interface RequestState {
  db: DatabaseState;
  sessions: Map<string, SessionEntry>;
  searches: Map<string, number[]>;
  dirty: boolean;
  pending: Promise<unknown>[];
}

export const requestState = new AsyncLocalStorage<RequestState>();

const memorySessions = new Map<string, SessionEntry>();
const memorySearches = new Map<string, number[]>();

function sessionStore(): Map<string, SessionEntry> {
  return requestState.getStore()?.sessions ?? memorySessions;
}

function searchStore(): Map<string, number[]> {
  return requestState.getStore()?.searches ?? memorySearches;
}

function markDirty(): void {
  const ctx = requestState.getStore();
  if (ctx) ctx.dirty = true;
}

// Only a hash of the token is stored, so a database leak does not expose live sessions.
function sessionKey(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/** Work that outlives the handler. On a database it finishes before the state is committed. */
export function runInBackground(task: Promise<unknown>): void {
  const safe = task.catch((err) => console.error('Background task failed:', err));
  requestState.getStore()?.pending.push(safe);
}

export const DEFAULT_SETTINGS: RegistrySettings = {
  companyName: 'Emperium Properties',
  ownershipValidityDays: 90,
  expiryWarningDays: 5,
  renewalWindowDays: 7,
  searchLimitPerMinute: 10,
  disputeSlaHours: 48,
};

export const DEFAULT_GHL_SETTINGS: GhlSettings = {
  autoSyncOnRegister: false,
  autoSyncOnUpdate: false,
  outboundWebhookUrl: '',
  defaultImportOwnerId: '',
};

export function createEmptyState(): DatabaseState {
  return {
    initialized: false,
    setupCompletedAt: null,
    clientCounter: 0,
    disputeCounter: 0,
    settings: { ...DEFAULT_SETTINGS },
    users: [],
    clients: [],
    disputes: [],
    duplicateAttempts: [],
    searchLogs: [],
    auditLogs: [],
    notifications: [],
    projects: [],
    ghlSettings: { ...DEFAULT_GHL_SETTINGS },
    ghlLogs: [],
  };
}

let dbState: DatabaseState | null = null;

/** Fills in fields missing from data saved by an older version. */
export function hydrateState(parsed: Partial<DatabaseState>): DatabaseState {
  return {
    ...createEmptyState(),
    ...parsed,
    settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) },
    ghlSettings: { ...DEFAULT_GHL_SETTINGS, ...(parsed.ghlSettings || {}) },
    ghlLogs: Array.isArray(parsed.ghlLogs) ? parsed.ghlLogs : [],
  };
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function loadDb(): DatabaseState {
  const ctx = requestState.getStore();
  if (ctx) return ctx.db;
  if (dbState) return dbState;
  ensureDataDir();
  // Verify path confinement
  if (!STORE_PATH.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid store path configuration');
  }
  if (fs.existsSync(STORE_PATH)) {
    try {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<DatabaseState>;
      dbState = hydrateState(parsed);
      return dbState;
    } catch {
      dbState = createEmptyState();
      return dbState;
    }
  }
  dbState = createEmptyState();
  return dbState;
}

/** Forgets the cached state so the next loadDb() reads the saved copy. */
export function reloadDb(): void {
  dbState = null;
}

export function saveDb(state: DatabaseState = loadDb()): void {
  const ctx = requestState.getStore();
  if (ctx) {
    ctx.db = state;
    ctx.dirty = true;
    return;
  }
  ensureDataDir();
  if (
    !STORE_PATH.startsWith(DATA_DIR + path.sep) ||
    !TEMP_PATH.startsWith(DATA_DIR + path.sep)
  ) {
    throw new Error('Invalid store path configuration');
  }
  fs.writeFileSync(TEMP_PATH, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(TEMP_PATH, STORE_PATH);
  dbState = state;
}

export function hashPassword(password: string, existingSalt?: string): {
  hash: string;
  salt: string;
} {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifyPassword(
  password: string,
  salt: string,
  expectedHash: string
): boolean {
  const { hash } = hashPassword(password, salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function safeCompareStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function toPublicUser(user: StoredUser): PublicUser {
  const { passwordHash: _ph, passwordSalt: _ps, ...rest } = user;
  return rest;
}

export function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

export function formatRecordNumber(num: number): string {
  return `EMP-${String(num).padStart(4, '0')}`;
}

export function formatDisputeNumber(num: number): string {
  return `DSP-${String(num).padStart(4, '0')}`;
}

export function normalizePhone(raw: string): string | null {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 10) return digits;
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return null;
}

export function addDaysIso(isoOrDate: string | Date, days: number): string {
  const dt = typeof isoOrDate === 'string' ? new Date(isoOrDate) : new Date(isoOrDate.getTime());
  dt.setDate(dt.getDate() + days);
  return dt.toISOString();
}

export function daysUntil(isoDate: string): number {
  const now = new Date();
  const target = new Date(isoDate);
  const diffMs = target.getTime() - now.getTime();
  return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
}

export function createSession(userId: string): SessionEntry & { token: string } {
  const token = crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  const entry: SessionEntry = {
    userId,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };
  const sessions = sessionStore();
  for (const [key, existing] of sessions) {
    if (existing.expiresAt <= now) sessions.delete(key);
  }
  sessions.set(sessionKey(token), entry);
  markDirty();
  return { token, ...entry };
}

export function getSession(token: string | undefined): SessionEntry | null {
  if (!token) return null;
  const entry = sessionStore().get(sessionKey(token));
  if (!entry || entry.expiresAt <= Date.now()) return null;
  return entry;
}

export function deleteSession(token: string | undefined): void {
  if (!token) return;
  sessionStore().delete(sessionKey(token));
  markDirty();
}

export function revokeUserSessions(userId: string): void {
  const sessions = sessionStore();
  for (const [key, entry] of sessions) {
    if (entry.userId === userId) sessions.delete(key);
  }
  markDirty();
}

export function consumeSearchQuota(
  userId: string,
  limitPerMinute: number
): { allowed: boolean; used: number } {
  const searchTimestampsByUser = searchStore();
  markDirty();
  const now = Date.now();
  const windowStart = now - 60 * 1000;
  const existing = (searchTimestampsByUser.get(userId) || []).filter(
    (ts) => ts > windowStart
  );
  if (existing.length >= limitPerMinute) {
    searchTimestampsByUser.set(userId, existing);
    return { allowed: false, used: existing.length };
  }
  existing.push(now);
  searchTimestampsByUser.set(userId, existing);
  return { allowed: true, used: existing.length };
}

export function addNotification(
  state: DatabaseState,
  input: Omit<NotificationRecord, 'id' | 'read' | 'createdAt'>
): void {
  state.notifications.unshift({
    id: makeId('ntf'),
    read: false,
    createdAt: new Date().toISOString(),
    ...input,
  });
  // Keep notification list bounded per workspace
  if (state.notifications.length > 500) {
    state.notifications = state.notifications.slice(0, 500);
  }
}

export function notifyAdmins(
  state: DatabaseState,
  input: Omit<NotificationRecord, 'id' | 'userId' | 'read' | 'createdAt'>
): void {
  const admins = state.users.filter((u) => u.role === 'admin' && u.isActive);
  for (const admin of admins) {
    addNotification(state, { ...input, userId: admin.id });
  }
}

export function addAudit(
  state: DatabaseState,
  actor: { id: string; name: string; role: UserRole },
  action: string,
  entityType: string,
  entityId: string,
  details: string
): void {
  state.auditLogs.unshift({
    id: makeId('aud'),
    actorId: actor.id,
    actorName: actor.name,
    actorRole: actor.role,
    action,
    entityType,
    entityId,
    details,
    timestamp: new Date().toISOString(),
  });
  if (state.auditLogs.length > 1000) {
    state.auditLogs = state.auditLogs.slice(0, 1000);
  }
}

export function addGhlLog(
  state: DatabaseState,
  entry: Omit<GhlSyncLogRecord, 'id' | 'timestamp'>
): GhlSyncLogRecord {
  const record: GhlSyncLogRecord = {
    id: makeId('ghl'),
    timestamp: new Date().toISOString(),
    ...entry,
  };
  state.ghlLogs.unshift(record);
  if (state.ghlLogs.length > 300) {
    state.ghlLogs = state.ghlLogs.slice(0, 300);
  }
  return record;
}

/**
 * Evaluates ownership expiry and approaching-expiry warnings across all non-Dead Lead clients.
 */
export function runExpirySweep(state: DatabaseState = loadDb()): boolean {
  let changed = false;
  const now = new Date();
  const warningDays = state.settings.expiryWarningDays;

  for (const client of state.clients) {
    if (client.status === 'Dead Lead') continue;
    const expiry = new Date(client.ownershipExpiryDate);
    const msLeft = expiry.getTime() - now.getTime();
    const dLeft = Math.ceil(msLeft / (1000 * 60 * 60 * 24));

    if (msLeft <= 0 && client.status !== 'Expired') {
      client.status = 'Expired';
      client.updatedAt = now.toISOString();
      client.history.unshift({
        id: makeId('hst'),
        action: 'Ownership Expired',
        summary: `Ownership validity period elapsed (${state.settings.ownershipValidityDays} days). Record marked Expired.`,
        actorId: 'system',
        actorName: 'Registry System',
        timestamp: now.toISOString(),
      });
      addAudit(
        state,
        { id: 'system', name: 'Registry System', role: 'admin' },
        'OWNERSHIP_EXPIRED',
        'client',
        client.id,
        `${client.recordNumber} (${client.name}) expired; owner notified.`
      );
      addNotification(state, {
        userId: client.ownerId,
        type: 'expiry',
        title: `Ownership Expired: ${client.recordNumber}`,
        message: `Your ownership of ${client.name} has expired. You may request a renewal from My Expiry.`,
        entityType: 'client',
        entityId: client.id,
      });
      changed = true;
    } else if (
      msLeft > 0 &&
      dLeft <= warningDays &&
      !client.expiryWarningSent &&
      client.status !== 'Expired'
    ) {
      client.expiryWarningSent = true;
      addNotification(state, {
        userId: client.ownerId,
        type: 'expiry',
        title: `Expiring in ${dLeft} Day${dLeft === 1 ? '' : 's'}: ${client.recordNumber}`,
        message: `Client ${client.name} will expire on ${expiry.toLocaleDateString()}. Submit a renewal request if active.`,
        entityType: 'client',
        entityId: client.id,
      });
      changed = true;
    }
  }

  if (changed) {
    saveDb(state);
  }
  return changed;
}

export function isSetupRequired(): boolean {
  const state = loadDb();
  const hasAdminEnv = Boolean(process.env.ADMIN_PASSWORD?.trim());
  const hasAdminUser = state.users.some((u) => u.role === 'admin');
  return !hasAdminUser && !hasAdminEnv;
}

export function ensureEnvAdminIfConfigured(): void {
  const envPass = process.env.ADMIN_PASSWORD?.trim();
  if (!envPass) return;
  const state = loadDb();
  const existingAdmin = state.users.find(
    (u) => u.role === 'admin' && u.loginId.toLowerCase() === 'admin'
  );
  if (!existingAdmin) {
    const { hash, salt } = hashPassword(envPass);
    const now = new Date().toISOString();
    state.users.push({
      id: makeId('usr'),
      loginId: 'admin',
      name: 'System Administrator',
      role: 'admin',
      company: state.settings.companyName,
      email: 'admin@emperium.local',
      phone: '',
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
    });
    state.initialized = true;
    state.setupCompletedAt = state.setupCompletedAt || now;
    saveDb(state);
  }
}

function isoDaysAgo(days: number, hourOffset = 10): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hourOffset, 15, 0, 0);
  return d.toISOString();
}

/**
 * Populates realistic starter projects, agents, and brokers ONLY when chosen by the user
 * during first-run setup. Keeps clients, disputes, duplicate attempts, search logs, and
 * dashboards completely clean at 0 for fresh testing. Uses the user-chosen password.
 */
export function seedSampleWorkspace(
  state: DatabaseState,
  adminUser: StoredUser,
  sampleMemberPassword: string
): void {
  const now = new Date().toISOString();

  const makeMember = (
    loginId: string,
    name: string,
    role: UserRole,
    company: string,
    phone: string,
    email: string,
    kycStatus: KycStatus,
    reraNumber: string,
    pan: string
  ): StoredUser => {
    const { hash, salt } = hashPassword(sampleMemberPassword);
    return {
      id: makeId('usr'),
      loginId,
      name,
      role,
      company,
      phone,
      email,
      isActive: true,
      kycStatus,
      kycDetails: {
        reraNumber,
        pan,
        address: 'Sector 62, Golf Course Extension Road, Gurugram',
        bankDetails: 'HDFC Bank · A/C ending 4421 · IFSC HDFC0001204',
        submittedAt: isoDaysAgo(14),
        reviewedAt: kycStatus !== 'Pending' ? isoDaysAgo(10) : undefined,
        reviewedBy: kycStatus !== 'Pending' ? adminUser.name : undefined,
        rejectionReason:
          kycStatus === 'Rejected' ? 'PAN scan mismatch with registered firm name.' : undefined,
        history: [
          {
            id: makeId('kych'),
            status: 'Pending',
            reason: 'Initial KYC documents submitted',
            actorId: 'self',
            actorName: name,
            timestamp: isoDaysAgo(14),
          },
          ...(kycStatus !== 'Pending'
            ? [
                {
                  id: makeId('kych'),
                  status: kycStatus,
                  reason:
                    kycStatus === 'Verified'
                      ? 'RERA registration & PAN verified.'
                      : 'PAN scan mismatch with registered firm name.',
                  actorId: adminUser.id,
                  actorName: adminUser.name,
                  timestamp: isoDaysAgo(10),
                },
              ]
            : []),
        ],
      },
      passwordHash: hash,
      passwordSalt: salt,
      createdAt: isoDaysAgo(30),
      updatedAt: now,
    };
  };

  const agent1 = makeMember(
    'agent.priya',
    'Priya Nair',
    'agent',
    'Emperium Internal Sales',
    '9811011001',
    'priya.nair@emperium.local',
    'Verified',
    'HRERA-INT-2025-104',
    'ABCPN4120K'
  );
  const agent2 = makeMember(
    'agent.rohan',
    'Rohan Kapoor',
    'agent',
    'Emperium Internal Sales',
    '9811011002',
    'rohan.kapoor@emperium.local',
    'Verified',
    'HRERA-INT-2025-119',
    'ABCRK8812M'
  );
  const broker1 = makeMember(
    'broker.vikram',
    'Vikram Sharma',
    'broker',
    'Meridian Realty Partners',
    '9811022001',
    'vikram@meridianrealty.example',
    'Verified',
    'RC/REP/HARERA/GGM/742/2024',
    'BKLVS9021D'
  );
  const broker2 = makeMember(
    'broker.ananya',
    'Ananya Deshmukh',
    'broker',
    'Skyline Channel Advisors',
    '9811022002',
    'ananya@skylineadvisors.example',
    'Pending',
    'RC/REP/HARERA/GGM/881/2025',
    'DFPAD5531P'
  );
  const broker3 = makeMember(
    'broker.kabir',
    'Kabir Malhotra',
    'broker',
    'Crestline Estates',
    '9811022003',
    'kabir@crestline.example',
    'Rejected',
    'RC/REP/HARERA/GGM/610/2023',
    'GHJKM7721Q'
  );

  state.users.push(agent1, agent2, broker1, broker2, broker3);

  const projects: ProjectRecord[] = [
    {
      id: makeId('prj'),
      name: 'Emperium Premiere',
      location: 'Sector 37C, Dwarka Expressway',
      city: 'Gurugram',
      state: 'Haryana',
      country: 'India',
      propertyType: 'Flat',
      status: 'Active',
      facing: 'North-East Park Facing',
      priceRange: '₹1.85 Cr – ₹3.40 Cr',
      startingPrice: 18500000,
      builderName: 'Emperium Buildtech Pvt. Ltd.',
      builderInfo: 'Flagship residential development across 11.4 acres with club conservatory.',
      reraNumber: 'RC/REP/HARERA/GGM/812/544/2024/39',
      description: 'Three-side open high-rise residences with private sky decks and direct expressway access.',
      highlights: 'IGBC Gold pre-certified · 3.2m floor height · EV-ready bays',
      launchDate: '2025-02-15',
      possessionDate: '2028-12-30',
      amenities: ['Clubhouse', 'Lap Pool', 'Co-working Lounge', 'Tennis Court', 'EV Charging'],
      configurations: ['3 BHK + Study (2,150 sq ft)', '4 BHK Luxe (2,980 sq ft)'],
      units: [
        { id: makeId('unt'), unitNumber: 'T1-0802', type: '3 BHK + Study', status: 'Available', price: 19200000 },
        { id: makeId('unt'), unitNumber: 'T1-1201', type: '4 BHK Luxe', status: 'Booked', price: 28900000 },
        { id: makeId('unt'), unitNumber: 'T2-1504', type: '4 BHK Luxe', status: 'Sold', price: 31200000 },
        { id: makeId('unt'), unitNumber: 'T2-0603', type: '3 BHK + Study', status: 'Reserved', price: 18800000 },
      ],
      createdAt: isoDaysAgo(120),
      updatedAt: now,
    },
  ];
  state.projects.push(...projects);

  addAudit(
    state,
    { id: adminUser.id, name: adminUser.name, role: 'admin' },
    'WORKSPACE_INITIALIZED',
    'system',
    'cor',
    'Emperium COR initialized with starter projects and partner logins (0 client records).'
  );
}
