// apps/mobile/src/types/admin.ts
// Re-exports shared entity types + mobile-specific response/request envelopes.

// ── Re-exports from shared ──
export type {
  AdminUser,
  AdminUserSummary,
  AdminNotification,
  PatientIntakeConfig,
  MedOrderItem,
  SpecialtyBreakdownItem,
  PaginationParams,
  UserCountStatistics,
  DateRange,
  StorageStats,
  StorageImage,
  ProfileUpdateRequest,
  ForgotPasswordUser,
} from '@firstline/shared/admin';

import type {
  ActivityMetrics as SharedActivityMetrics,
  StatisticsData as SharedStatisticsData,
} from '@firstline/shared/admin';

/**
 * The Statistics screen's activity numbers. Last week / last month signups are counted from the
 * phone's own rows; no server route gives them, so on the server path they are unknown (null).
 */
export interface ActivityMetrics
  extends Omit<SharedActivityMetrics, 'lastWeekSignups' | 'lastMonthSignups'> {
  lastWeekSignups: number | null;
  lastMonthSignups: number | null;
}

export interface StatisticsData extends Omit<SharedStatisticsData, 'activityMetrics'> {
  activityMetrics: ActivityMetrics;
}

// Backward-compat alias: mobile code uses ExistingUserSummary everywhere
import type { AdminUserSummary } from '@firstline/shared/admin';
export type ExistingUserSummary = AdminUserSummary;

// ── Mobile-only response/request envelopes ──

export interface AdminListResponse {
  admins: import('@firstline/shared/admin').AdminUser[];
}

export interface AdminSearchResponse {
  admins: import('@firstline/shared/admin').AdminUser[];
}

export interface ExistingUsersResponse {
  users: AdminUserSummary[];
}

export interface NewUsersResponse {
  users: AdminUserSummary[];
  totalPages: number;
  currentPage: number;
}

export interface DeniedUsersResponse {
  users: AdminUserSummary[];
  totalPages: number;
  currentPage: number;
}

export interface ApproveUsersRequest {
  userIds: string[];
  /** Also add the approved people to this mission (POST approve-users takes it, as on the web). */
  missionId?: string;
}

// ── New signups, create user, user logs (admin parity M1b) ──

/** The staff bot link of a waiting account, from GET /api/admin/GET/new-users (not synced). */
export interface SignupTelegram {
  /** The link's id when the person connected Telegram to the staff bot, else null. */
  telegramLinked: string | null;
  telegramUsername: string | null;
  telegramFirstName: string | null;
}

/** One medical licence of GET /api/admin/get-medical-license (signed address, 30 minutes). */
export interface MedicalLicenceFile {
  specialty: string;
  signedUrl: string;
  uploadedAt?: string | null;
  mimeType?: string;
}

export interface MedicalLicenceResponse {
  licenses: MedicalLicenceFile[];
  userId: string;
  userName: string;
  accountType?: string;
}

/** A follow-up email already sent to an admin-created account. */
export interface FollowUpEmailSent {
  sentBy: { adminId: string; adminEmail: string; adminName: string };
  sentAt: string;
  emailType: string;
}

/** An admin-created account not confirmed yet (GET /api/admin-signup/pending-users). */
export interface PendingAdminCreatedUser {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  accountType: string;
  doctorSpecialty?: string[] | null;
  emailSentDate?: string | null;
  confirmationTokenExpiry?: string | null;
  adminCreatedBy?: {
    adminId: string;
    adminEmail: string;
    adminName: string;
    createdAt: string;
  } | null;
  adminCreatedDate?: string | null;
  followUpEmails?: FollowUpEmailSent[];
}

export interface PendingAdminCreatedResponse {
  success: boolean;
  pendingUsers: PendingAdminCreatedUser[];
}

/** A row of GET /api/admin/GET/search-users. */
export interface FoundPerson {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  accountType?: string;
}

/** Offset pages, as GET /api/user-profile-logs and GET call-logs answer. */
export interface OffsetPagination {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** One entry of every person's profile log (GET /api/user-profile-logs?page=&limit=). */
export interface AllUsersLogEntry {
  id: string;
  userId: string;
  changedBy: string;
  changedAt: string;
  changes: import('@firstline/shared/user').ProfileLogChange[];
  isAdminAction: boolean;
  userEmail?: string | null;
  userName?: string | null;
}

export interface AllUsersLogResponse {
  logs: AllUsersLogEntry[];
  pagination: OffsetPagination;
}

export interface AdminCallPerson {
  id: string;
  name: string;
  email: string;
  image: string | null;
  accountType: string;
  status?: string;
  joinedAt?: string | null;
}

/** One staff call of GET /api/admin/GET/call-logs. */
export interface AdminCallLog {
  callId: string;
  kind: 'audio' | 'video';
  status: import('@firstline/shared/calls').CallStatus;
  isGroupCall: boolean;
  startedAt: string;
  answeredAt: string | null;
  endedAt: string | null;
  durationSeconds: number | null;
  endReason: string | null;
  caller: AdminCallPerson | null;
  callees: AdminCallPerson[];
}

export interface AdminCallLogResponse {
  calls: AdminCallLog[];
  pagination: OffsetPagination;
}

export type CallLogStatusFilter = 'all' | 'completed' | 'missed' | 'declined';

export interface DenyUsersRequest {
  userIds: string[];
}

export interface ReApproveUsersRequest {
  userIds: string[];
}

export interface AdminMgmtAddRequest {
  userId: string;
}

export interface AdminMgmtRemoveRequest {
  adminId: string;
}

export interface ForgotPasswordUserSearchResponse {
  user: import('@firstline/shared/admin').ForgotPasswordUser;
}

export interface GenerateForgotPasswordLinkRequest {
  userId: string;
}

export interface GenerateForgotPasswordLinkResponse {
  resetLink: string;
  resetLinkExpiration: string | Date;
}

export interface SendUserEmailRequest {
  userId: string;
  confirmationToken: string;
}

export interface SendPasswordResetEmailRequest {
  userId: string;
}

export interface UserNotificationsResponse {
  notifications: import('@firstline/shared/admin').AdminNotification[];
  totalCount: number;
  totalPages: number;
  currentPage: number;
}

export interface PatientIntakeGetResponse {
  success: boolean;
  patientIntakes: import('@firstline/shared/admin').PatientIntakeConfig[];
}

export interface PatientIntakeUpdateRequest {
  intakeMessage: string;
  confirmationMessage?: string;
  /** The editor's choice: a stock message ('default') or the admin's own ('custom'). */
  mode?: 'default' | 'custom';
}

export interface PatientIntakeUpdateResponse {
  success: boolean;
  patientIntake: import('@firstline/shared/admin').PatientIntakeConfig;
}

export interface MedOrdersResponse {
  orders: import('@firstline/shared/admin').MedOrderItem[];
  totalPages: number;
  currentPage: number;
  totalOrders: number;
}

export interface SpecialtyBreakdownResponse {
  specialtyBreakdown: import('@firstline/shared/admin').SpecialtyBreakdownItem[];
}

export interface ImageStorageListResponse {
  images: import('@firstline/shared/admin').StorageImage[];
  totalCount: number;
  totalPages: number;
  currentPage: number;
  stats?: import('@firstline/shared/admin').StorageStats;
}

export interface ImageStorageStatsResponse {
  stats: import('@firstline/shared/admin').StorageStats;
}

