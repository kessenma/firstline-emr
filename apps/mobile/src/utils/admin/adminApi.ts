// apps/mobile/src/utils/admin/adminApi.ts
import { storageUtils } from '../../utils/storage';
import { getApiUrl } from '../../config';
import { DemoBlockedError, demoBlockedMessage } from '../demoBlocked';
import { failureMessage } from '../apiFailure';
import type { AdminUserChanges } from '../adminUserEdit';
import {
  buildQueryParams,
  validatePagination,
  normalizeAdmin,
} from './adminHelpers';
import {
  AdminListResponse,
  AdminSearchResponse,
  AdminMgmtAddRequest,
  AdminMgmtRemoveRequest,
  ExistingUsersResponse,
  NewUsersResponse,
  DeniedUsersResponse,
  ApproveUsersRequest,
  DenyUsersRequest,
  ReApproveUsersRequest,
  ForgotPasswordUserSearchResponse,
  GenerateForgotPasswordLinkRequest,
  GenerateForgotPasswordLinkResponse,
  SendUserEmailRequest,
  SendPasswordResetEmailRequest,
  UserNotificationsResponse,
  PatientIntakeGetResponse,
  PatientIntakeUpdateRequest,
  PatientIntakeUpdateResponse,
  MedOrdersResponse,
  SpecialtyBreakdownResponse,
  StatisticsData,
  UserCountStatistics,
  ActivityMetrics,
  ImageStorageListResponse,
  ImageStorageStatsResponse,
} from '../../types/admin';
import type {
  StorageCategoryId,
  StorageCategoryGroup,
} from '@firstline/shared/admin';
import { isClinician, isTriage } from '@firstline/shared/user';
import type {
  AdminTwoFactorPolicySummary,
  AdminTwoFactorResetResult,
  AdminTwoFactorSummary,
  TwoFactorResetCodeResult,
  TwoFactorResetRequestList,
  TwoFactorResetRequestView,
} from '@firstline/shared/2fa';
import { serverAnswerError } from '../logSafe';
import { sessionEvents } from '../../services/sessionEvents';

class AdminApiClient {
  private getAuthHeaders(): Record<string, string> {
    const token = storageUtils.getToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    return headers;
  }

  private async request<T>(endpoint: string, init?: RequestInit): Promise<T> {
    const url = getApiUrl(endpoint);
    const response = await fetch(url, {
      ...init,
      headers: {
        ...((init?.headers as Record<string, string>) || {}),
        ...this.getAuthHeaders(),
      },
    });
    if (!response.ok) {
      // 401: the session is missing or has ended (every admin route answers so; a signed-in
      // non-admin gets 403). AuthContext asks the server about the session and signs out
      // through its one path only when it really is over, so an admin whose session is fine
      // stays signed in.
      if (response.status === 401) sessionEvents.emitUnauthorized();
      const text = await response.text().catch(() => '');
      // A demo server's "not allowed": its plain text, not the raw JSON body.
      const demoMessage = demoBlockedMessage(response.status, text);
      if (demoMessage) throw new DemoBlockedError(demoMessage);
      // The server's own sentence when it sent one; never a raw body (a 404 is an HTML page).
      throw serverAnswerError(failureMessage(response.status, text, 'Request failed'), response.status);
    }
    return response.json();
  }

  /**
   * Change another person's profile as the admin: PATCH /api/user/{id}, which writes the
   * change to that person's profile log. Send only the fields that changed.
   */
  async updateUser(
    userId: string,
    changes: AdminUserChanges,
  ): Promise<AdminUserChanges & { id: string }> {
    return this.request(`/user/${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      body: JSON.stringify(changes),
    });
  }

  async getExistingAdmins(): Promise<AdminListResponse> {
    const data = await this.request<AdminListResponse>(
      '/admin/GET/existing-admins',
    );
    return { admins: data.admins.map(normalizeAdmin) };
  }

  async searchAdmins(search: string): Promise<AdminSearchResponse> {
    const qs = buildQueryParams({ search });
    const data = await this.request<AdminSearchResponse>(
      `/admin/GET/admin-mgmt-search${qs}`,
    );
    return { admins: data.admins.map(normalizeAdmin) };
  }

  async addAdmin(req: AdminMgmtAddRequest): Promise<{ message: string }> {
    return this.request('/admin/POST/admin-mgmt-add', {
      method: 'POST',
      body: JSON.stringify(req),
    });
  }

  async removeAdmin(req: AdminMgmtRemoveRequest): Promise<{ message: string }> {
    return this.request('/admin/POST/admin-mgmt-remove', {
      method: 'POST',
      body: JSON.stringify(req),
    });
  }

  async getExistingUsers(search?: string): Promise<ExistingUsersResponse> {
    const qs = buildQueryParams({ search });
    return this.request(`/admin/GET/existing-users${qs}`);
  }

  async getNewUsers(params?: {
    page?: number;
    limit?: number;
  }): Promise<NewUsersResponse> {
    const { page, limit } = validatePagination(params);
    const qs = buildQueryParams({ page, limit });
    return this.request(`/admin/GET/new-users${qs}`);
  }

  async getDeniedUsers(params?: {
    page?: number;
    limit?: number;
  }): Promise<DeniedUsersResponse> {
    const { page, limit } = validatePagination(params);
    const qs = buildQueryParams({ page, limit });
    return this.request(`/admin/GET/denied-users${qs}`);
  }

  async approveUsers(req: ApproveUsersRequest): Promise<{ message: string }> {
    return this.request('/admin/POST/approve-users', {
      method: 'POST',
      body: JSON.stringify(req),
    });
  }

  async denyUsers(
    req: DenyUsersRequest,
  ): Promise<{ message: string; updatedCount?: number }> {
    return this.request('/admin/POST/deny-users', {
      method: 'POST',
      body: JSON.stringify(req),
    });
  }

  async denyExistingUsers(req: DenyUsersRequest): Promise<{ message: string }> {
    return this.request('/admin/POST/deny-existing-users', {
      method: 'POST',
      body: JSON.stringify(req),
    });
  }

  async reApproveUsers(
    req: ReApproveUsersRequest,
  ): Promise<{ message: string }> {
    return this.request('/admin/POST/re-approve-users', {
      method: 'POST',
      body: JSON.stringify(req),
    });
  }

  async searchUsersByEmail(email: string): Promise<{
    users: Array<{
      id: string;
      email: string;
      firstName: string;
      lastName: string;
    }>;
  }> {
    const qs = buildQueryParams({ email });
    return this.request(`/admin/GET/search-users${qs}`);
  }

  async getDoctorSpecialtyBreakdown(): Promise<SpecialtyBreakdownResponse> {
    return this.request('/admin/GET/doctor-specialty-breakdown');
  }

  async getStatisticsDoctorSpecialtySpread(): Promise<SpecialtyBreakdownResponse> {
    return this.request('/admin/GET/statistics/doctor-specialty-spread');
  }

  async getPatientIntake(): Promise<PatientIntakeGetResponse> {
    return this.request('/admin/GET/patient-intake');
  }

  async updatePatientIntake(
    req: PatientIntakeUpdateRequest,
  ): Promise<PatientIntakeUpdateResponse> {
    return this.request('/admin/POST/patient-intake', {
      method: 'POST',
      body: JSON.stringify(req),
    });
  }

  async getUserNotifications(params?: {
    page?: number;
    limit?: number;
    userId?: string;
    type?: 'message' | 'alert' | 'all';
  }): Promise<UserNotificationsResponse> {
    const { page, limit } = validatePagination(params);
    const qs = buildQueryParams({
      page,
      limit,
      userId: params?.userId,
      type: params?.type,
    });
    return this.request(`/admin/GET/user-notifications${qs}`);
  }

  async getMedOrders(params?: {
    page?: number;
    limit?: number;
  }): Promise<MedOrdersResponse> {
    const { page, limit } = validatePagination(params);
    const qs = buildQueryParams({ page, limit });
    return this.request(`/admin/GET/med-orders${qs}`);
  }

  async forgotPasswordUserSearch(
    email: string,
  ): Promise<ForgotPasswordUserSearchResponse> {
    const qs = buildQueryParams({ email });
    return this.request(`/admin/GET/forgot-password/user-search${qs}`);
  }

  async generateForgotPasswordLink(
    req: GenerateForgotPasswordLinkRequest,
  ): Promise<GenerateForgotPasswordLinkResponse> {
    return this.request('/admin/POST/forgot-password-link', {
      method: 'POST',
      body: JSON.stringify(req),
    });
  }

  async sendUserEmail(
    req: SendUserEmailRequest,
  ): Promise<{ success?: boolean; message: string }> {
    return this.request('/admin/POST/send-user-email', {
      method: 'POST',
      body: JSON.stringify(req),
    });
  }

  async sendPasswordResetEmail(
    req: SendPasswordResetEmailRequest,
  ): Promise<{ message: string }> {
    return this.request('/admin/POST/send-password-reset-email', {
      method: 'POST',
      body: JSON.stringify(req),
    });
  }

  /**
   * A person's second sign-in step, as an administrator sees it, with the organization's
   * reset setting and a request waiting for a second administrator (newer servers).
   */
  async getTwoFactorSummary(
    userId: string,
  ): Promise<AdminTwoFactorSummary & AdminTwoFactorPolicySummary> {
    return this.request(`/admin/GET/two-factor?userId=${encodeURIComponent(userId)}`);
  }

  /** Reset a person's second sign-in step; the answer holds one temporary code. */
  async resetTwoFactor(userId: string): Promise<AdminTwoFactorResetResult> {
    return this.request('/admin/POST/reset-two-factor', {
      method: 'POST',
      body: JSON.stringify({ userId }),
    });
  }

  // Two-factor resets that need a second administrator (organization setting "two_admins")

  /** Requests waiting for a second administrator, or approved and the code not made. */
  async getTwoFactorResetRequests(): Promise<TwoFactorResetRequestList> {
    return this.request('/admin/GET/two-factor-reset-requests');
  }

  /** Ask for a reset after confirming who the person is. */
  async askTwoFactorReset(
    userId: string,
  ): Promise<{ request: TwoFactorResetRequestView; notified: number }> {
    return this.request('/admin/POST/two-factor-reset-requests', {
      method: 'POST',
      body: JSON.stringify({ userId, identityConfirmed: true }),
    });
  }

  /** Approve (the reset happens now) or decline another administrator's request. */
  async decideTwoFactorReset(
    requestId: string,
    decision: 'approve' | 'decline',
  ): Promise<{ request: TwoFactorResetRequestView }> {
    return this.request('/admin/POST/two-factor-reset-requests/decide', {
      method: 'POST',
      body: JSON.stringify({ requestId, decision }),
    });
  }

  /** Make the temporary code after approval; shown once. */
  async makeTwoFactorResetCode(requestId: string): Promise<TwoFactorResetCodeResult> {
    return this.request('/admin/POST/two-factor-reset-requests/code', {
      method: 'POST',
      body: JSON.stringify({ requestId }),
    });
  }

  // Statistics endpoints
  async getStatistics(): Promise<StatisticsData> {
    // Fetch all statistics data in parallel
    const [
      newUsers,
      existingUsers,
      deniedUsers,
      admins,
      specialtyBreakdown,
      medOrders,
      notifications,
    ] = await Promise.all([
      this.getNewUsers({ page: 1, limit: 1 }),
      this.getExistingUsers(),
      this.getDeniedUsers({ page: 1, limit: 1 }),
      this.getExistingAdmins(),
      this.getStatisticsDoctorSpecialtySpread(),
      this.getMedOrders({ page: 1, limit: 1 }),
      this.getUserNotifications({ page: 1, limit: 1 }),
    ]);

    // Count users by account type
    const doctorCount = existingUsers.users.filter(
      u => isClinician(u.accountType),
    ).length;
    const triageCount = existingUsers.users.filter(
      u => isTriage(u.accountType),
    ).length;

    // The list routes answer totalPages = ceil(count / limit): asked for one row per page, that
    // is the number of pending (and of denied) accounts.
    const userCounts: UserCountStatistics = {
      totalUsers: existingUsers.users.length,
      newSignups: newUsers.totalPages,
      existingUsers: existingUsers.users.length,
      deniedUsers: deniedUsers.totalPages,
      adminUsers: admins.admins.length,
      doctorCount,
      triageCount,
    };

    // No route gives signups by date: unknown here. The screen counts them from the phone's
    // own rows when it has them.
    const activityMetrics: ActivityMetrics = {
      medicalOrdersCount: medOrders.totalOrders || 0,
      notificationsCount: notifications.totalCount || 0,
      lastWeekSignups: null,
      lastMonthSignups: null,
    };

    return {
      userCounts,
      specialtyBreakdown: specialtyBreakdown.specialtyBreakdown,
      activityMetrics,
      lastUpdated: new Date().toISOString(),
    };
  }

  async getPatientSpecialtyBreakdown(): Promise<SpecialtyBreakdownResponse> {
    return this.request('/admin/GET/statistics/patient-specialty-spread');
  }

  // Image Storage endpoints
  // Backed by the cached storage index on the web server, so sorting and page
  // numbers apply across the whole category rather than just the current page.

  async getImageStorageStats(
    refresh = false,
  ): Promise<ImageStorageStatsResponse> {
    const qs = refresh ? buildQueryParams({ refresh: 'true' }) : '';
    return this.request(`/admin/GET/image-storage/stats${qs}`);
  }

  async getImageStorageList(params?: {
    page?: number;
    limit?: number;
    sortBy?: 'uploadedAt' | 'fileName' | 'fileSize';
    order?: 'asc' | 'desc';
    category?: StorageCategoryId;
    group?: StorageCategoryGroup;
    search?: string;
    refresh?: boolean;
  }): Promise<ImageStorageListResponse> {
    const { page, limit } = validatePagination(params);
    const qs = buildQueryParams({
      page,
      limit,
      sortBy: params?.sortBy,
      order: params?.order,
      category: params?.category,
      group: params?.group,
      search: params?.search,
      refresh: params?.refresh ? 'true' : undefined,
    });
    return this.request(`/admin/GET/image-storage/list${qs}`);
  }

  // Listing URLs expire after an hour; call this to re-sign one whose preview
  // is still open.
  //
  // With `variant: 'thumb'` it returns the derived thumbnail, generating it on
  // demand. `url` is null when no thumbnail is possible (HEIC, oversized, an
  // unrenderable PDF) — callers fall back to a type icon.
  async getImageSignedUrl(
    key: string,
    opts?: { variant?: 'thumb' },
  ): Promise<{ url: string | null; thumbStatus?: 'ready' | 'unavailable' }> {
    const qs = buildQueryParams({ key, variant: opts?.variant });
    return this.request(`/admin/GET/image-storage/signed-url${qs}`);
  }
}

export const adminApi = new AdminApiClient();
