export type UserRole = 'admin' | 'agent' | 'broker';

export type KycStatus = 'Pending' | 'Verified' | 'Rejected';

export type ClientStatus =
  | 'Active'
  | 'Inactive'
  | 'Cold Lead'
  | 'Converted'
  | 'Dead Lead'
  | 'Expired';

export type PipelineStage =
  | 'Lead'
  | 'Interested'
  | 'Site Visit'
  | 'Offer'
  | 'Booked'
  | 'Sold';

export type RegistrationSource = 'Direct' | 'Broker';

export type DisputeStatus =
  | 'Open'
  | 'Under Review'
  | 'Awaiting Info'
  | 'Resolved'
  | 'Rejected';

export type DisputeOutcome = 'Keep' | 'Transfer';

export type InteractionType =
  | 'Note'
  | 'Call'
  | 'Meeting'
  | 'Site Visit'
  | 'Email'
  | 'WhatsApp';

export type PropertyType =
  | 'Plot'
  | 'Flat'
  | 'Villa'
  | 'Commercial'
  | 'Farmhouse';

export type ProjectStatus = 'Active' | 'Upcoming' | 'Completed' | 'On Hold';

export type UnitStatus = 'Available' | 'Reserved' | 'Booked' | 'Sold';

export interface KycHistoryEntry {
  id: string;
  status: KycStatus;
  reason?: string;
  actorId: string;
  actorName: string;
  timestamp: string;
}

export interface KycDetails {
  reraNumber: string;
  pan: string;
  address: string;
  bankDetails: string;
  submittedAt?: string;
  reviewedAt?: string;
  reviewedBy?: string;
  rejectionReason?: string;
  history: KycHistoryEntry[];
}

export interface PublicUser {
  id: string;
  loginId: string;
  name: string;
  role: UserRole;
  company?: string;
  phone?: string;
  email?: string;
  isActive: boolean;
  kycStatus: KycStatus;
  kycDetails: KycDetails;
  createdAt: string;
  updatedAt: string;
}

export interface InteractionEntry {
  id: string;
  type: InteractionType;
  note: string;
  actorId: string;
  actorName: string;
  createdAt: string;
}

export interface ClientHistoryEntry {
  id: string;
  action: string;
  summary: string;
  reason?: string;
  actorId: string;
  actorName: string;
  timestamp: string;
}

export interface RenewalRequest {
  reason: string;
  requestedById: string;
  requestedByName: string;
  requestedAt: string;
  status: 'Pending';
}

export interface ClientRecord {
  id: string;
  recordNumber: string;
  name: string;
  countryCode: string;
  phone: string;
  normalizedPhone: string;
  altCountryCode?: string;
  altPhone?: string;
  email?: string;
  city: string;
  budgetRange?: string;
  propertyType?: PropertyType | '';
  leadSource?: string;
  projectId?: string;
  projectName?: string;
  propertyInterest?: string;
  visitDate: string;
  visitTime: string;
  notes?: string;
  tags: string[];
  ownerId: string;
  ownerName: string;
  ownerRole: UserRole;
  source: RegistrationSource;
  status: ClientStatus;
  pipelineStage: PipelineStage;
  bookingValue: number;
  nextFollowUpDate?: string;
  followUpReason?: string;
  createdAt: string;
  updatedAt: string;
  ownershipExpiryDate: string;
  expiryWarningSent: boolean;
  renewalRequest?: RenewalRequest | null;
  interactions: InteractionEntry[];
  history: ClientHistoryEntry[];
  ghlContactId?: string;
  ghlSyncStatus?: 'Synced' | 'Pending' | 'Error' | 'Not Synced';
  ghlLastSyncedAt?: string;
  ghlLastError?: string;
}

export interface ClientOwnershipSummary {
  clientId: string;
  recordNumber: string;
  clientName: string;
  normalizedPhone: string;
  ownerId: string;
  ownerName: string;
  ownerRole: UserRole;
  source: RegistrationSource;
  status: ClientStatus;
  registeredAt: string;
  ownershipExpiryDate: string;
  isOwnedByCurrentUser: boolean;
}

export interface CheckClientResponse {
  available: boolean;
  normalizedPhone: string;
  searchesUsedInMinute: number;
  searchLimitPerMinute: number | null;
  existing?: ClientOwnershipSummary;
  message: string;
}

export interface DisputeComment {
  id: string;
  authorId: string;
  authorName: string;
  authorRole: UserRole;
  text: string;
  createdAt: string;
}

export interface DisputeStatusHistoryEntry {
  id: string;
  status: DisputeStatus;
  note?: string;
  actorId: string;
  actorName: string;
  timestamp: string;
}

export interface DisputeRecord {
  id: string;
  disputeNumber: string;
  clientId: string;
  clientRecordNumber: string;
  clientName: string;
  clientPhone: string;
  currentOwnerId: string;
  currentOwnerName: string;
  claimantId: string;
  claimantName: string;
  claimantRole: UserRole;
  createdById: string;
  createdByName: string;
  note: string;
  evidence?: string;
  status: DisputeStatus;
  resolutionOutcome?: DisputeOutcome;
  resolutionReason?: string;
  resolvedById?: string;
  resolvedByName?: string;
  resolvedAt?: string;
  duplicateAttemptId?: string;
  comments: DisputeComment[];
  statusHistory: DisputeStatusHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface DuplicateAttemptRecord {
  id: string;
  phone: string;
  normalizedPhone: string;
  attemptingUserId: string;
  attemptingUserName: string;
  attemptingUserRole: UserRole;
  existingClientId: string;
  existingClientRecordNumber: string;
  existingClientName: string;
  existingOwnerId: string;
  existingOwnerName: string;
  cleared: boolean;
  clearedByDisputeId?: string;
  openDisputeId?: string;
  openDisputeNumber?: string;
  timestamp: string;
}

export interface SearchLogRecord {
  id: string;
  phone: string;
  normalizedPhone: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  found: boolean;
  existingClientId?: string;
  existingClientRecordNumber?: string;
  timestamp: string;
}

export interface AuditLogRecord {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  timestamp: string;
}

export interface NotificationRecord {
  id: string;
  userId: string;
  type:
    | 'registration'
    | 'duplicate'
    | 'dispute'
    | 'transfer'
    | 'expiry'
    | 'renewal'
    | 'kyc'
    | 'system';
  title: string;
  message: string;
  entityType?: string;
  entityId?: string;
  read: boolean;
  createdAt: string;
}

export interface ProjectUnit {
  id: string;
  unitNumber: string;
  type: string;
  status: UnitStatus;
  price: number;
}

export interface ProjectRecord {
  id: string;
  name: string;
  location: string;
  city: string;
  state: string;
  country: string;
  propertyType: PropertyType;
  status: ProjectStatus;
  facing: string;
  priceRange: string;
  startingPrice: number;
  builderName: string;
  builderInfo: string;
  reraNumber: string;
  description: string;
  highlights: string;
  launchDate: string;
  possessionDate: string;
  amenities: string[];
  configurations: string[];
  units: ProjectUnit[];
  createdAt: string;
  updatedAt: string;
  // Computed by server
  linkedClientsCount?: number;
  bookedClientsCount?: number;
  soldClientsCount?: number;
}

export interface RegistrySettings {
  companyName: string;
  ownershipValidityDays: number;
  expiryWarningDays: number;
  renewalWindowDays: number;
  searchLimitPerMinute: number;
  disputeSlaHours: number;
}

export type GhlSyncDirection = 'GET' | 'POST' | 'WEBHOOK_IN' | 'WEBHOOK_OUT';
export type GhlSyncLogStatus = 'Success' | 'Error' | 'Skipped';

export interface GhlSettings {
  autoSyncOnRegister: boolean;
  autoSyncOnUpdate: boolean;
  outboundWebhookUrl: string;
  defaultImportOwnerId: string;
}

export interface GhlSyncLogRecord {
  id: string;
  direction: GhlSyncDirection;
  action: string;
  status: GhlSyncLogStatus;
  httpStatus?: number;
  entityType?: string;
  entityId?: string;
  summary: string;
  timestamp: string;
}

export interface GhlStatusResponse {
  apiKeyConfigured: boolean;
  locationIdConfigured: boolean;
  webhookSecretConfigured: boolean;
  baseUrl: string;
  apiMode: 'v2' | 'v1';
  webhookPath: string;
  settings: GhlSettings;
  stats: {
    syncedCount: number;
    unsyncedCount: number;
    errorCount: number;
    inboundCount: number;
    outboundCount: number;
    totalEvents: number;
  };
}

export interface GhlContactPreview {
  id: string;
  name: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  phone: string;
  normalizedPhone: string | null;
  city?: string;
  source?: string;
  tags: string[];
  dateAdded?: string;
  alreadyInCor: boolean;
  matchedClientId?: string;
  matchedClientRecordNumber?: string;
  matchedStatus?: ClientStatus;
  matchedOwnerName?: string;
  isDeadLead?: boolean;
}

export interface GhlPipelineStageSummary {
  id: string;
  name: string;
  position?: number;
}

export interface GhlPipelineSummary {
  id: string;
  name: string;
  stages: GhlPipelineStageSummary[];
}

export interface DailyTrendPoint {
  date: string;
  label: string;
  count: number;
}

export interface StageCountPoint {
  stage: PipelineStage;
  count: number;
  bookingValue: number;
}

export interface DashboardData {
  role: UserRole;
  stats: {
    totalClients: number;
    activeClients: number;
    expiredClients: number;
    expiringSoonClients: number;
    deadLeadClients: number;
    searchesToday: number;
    followUpsDue: number;
    openDisputes: number;
    activeDuplicateAttempts: number;
    pendingKyc: number;
    pendingRenewals: number;
    totalBrokersAgents: number;
    totalBookingValue: number;
  };
  mostRecentRegistration: ClientRecord | null;
  trend14Days: DailyTrendPoint[];
  pipelineCounts: StageCountPoint[];
  recentClients: ClientRecord[];
  upcomingFollowUps: ClientRecord[];
}

export interface LeaderboardEntry {
  userId: string;
  name: string;
  loginId: string;
  role: UserRole;
  company?: string;
  kycStatus: KycStatus;
  isActive: boolean;
  totalRegistrations: number;
  activeClients: number;
  convertedOrSold: number;
  bookingValue: number;
  duplicateAttempts: number;
  disputesRaised: number;
}

export interface AnalyticsData {
  totals: {
    clients: number;
    active: number;
    expired: number;
    converted: number;
    deadLeads: number;
    directCount: number;
    brokerCount: number;
    totalBookingValue: number;
    disputesTotal: number;
    disputesOpen: number;
    disputesResolvedKeep: number;
    disputesResolvedTransfer: number;
    disputesRejected: number;
    duplicatesTotal: number;
    duplicatesActive: number;
    searchesTotal: number;
  };
  trend14Days: DailyTrendPoint[];
  pipelineCounts: StageCountPoint[];
  statusCounts: Array<{ status: ClientStatus; count: number }>;
  leaderboard: LeaderboardEntry[];
  projectStats: Array<{
    projectId: string;
    name: string;
    city: string;
    status: ProjectStatus;
    propertyType: PropertyType;
    linked: number;
    booked: number;
    sold: number;
    totalUnits: number;
    availableUnits: number;
  }>;
}

export const PIPELINE_STAGES: PipelineStage[] = [
  'Lead',
  'Interested',
  'Site Visit',
  'Offer',
  'Booked',
  'Sold',
];

export const CLIENT_STATUSES: ClientStatus[] = [
  'Active',
  'Inactive',
  'Cold Lead',
  'Converted',
  'Dead Lead',
  'Expired',
];

export const DISPUTE_STATUSES: DisputeStatus[] = [
  'Open',
  'Under Review',
  'Awaiting Info',
  'Resolved',
  'Rejected',
];

export const INTERACTION_TYPES: InteractionType[] = [
  'Note',
  'Call',
  'Meeting',
  'Site Visit',
  'Email',
  'WhatsApp',
];

export const PROPERTY_TYPES: PropertyType[] = [
  'Plot',
  'Flat',
  'Villa',
  'Commercial',
  'Farmhouse',
];

export const PROJECT_STATUSES: ProjectStatus[] = [
  'Active',
  'Upcoming',
  'Completed',
  'On Hold',
];

export const UNIT_STATUSES: UnitStatus[] = [
  'Available',
  'Reserved',
  'Booked',
  'Sold',
];
