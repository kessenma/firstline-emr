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
}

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

