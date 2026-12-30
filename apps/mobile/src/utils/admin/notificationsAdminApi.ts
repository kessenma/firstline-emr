// apps/mobile/src/utils/admin/notificationsAdminApi.ts
//
// The calls behind Admin › Notifications that read the server (docs/features/admin-parity,
// M2, D6): the central and per-person lists, push monitoring and push devices. None of this
// is synced to phones, so every call needs a connection; a call that gets no answer says so
// (`offline`) instead of looking like an empty list. Same routes as the web's section.

import { getApiUrl } from '../../config';
import { TokenStorage } from '../../services/TokenStorage';
import { sessionEvents } from '../../services/sessionEvents';
import { failureMessage, NO_CONNECTION_MESSAGE, parseJsonBody } from '../apiFailure';
import {
  centralQuery,
  userNotificationsQuery,
  usableDevices,
  type CentralNotification,
  type CentralNotificationFilters,
  type PagedAnswer,
  type PushDevice,
  type PushDeviceStats,
  type PushGatewayHealth,
  type PushServerHealth,
  type PushStats,
  type UserNotificationFilters,
} from './notificationsAdmin';
import type { AdminNotification as UserNotificationRow } from '@firstline/shared/admin';

/** What a call answered: the body, or the sentence to show and whether it never got through. */
export type AdminAnswer<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; offline: boolean; status: number };

function headers(json: boolean): Record<string, string> {
  const out: Record<string, string> = {};
  if (json) out['Content-Type'] = 'application/json';
  const token = TokenStorage.getAuthToken();
  if (token) out.Authorization = `Bearer ${token}`;
  return out;
}

interface CallOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  fallback: string;
  /** Read a JSON body even on a refusal (the health routes answer 503 with a status). */
  bodyOnFailure?: (parsed: unknown) => boolean;
}

async function call<T>(path: string, options: CallOptions): Promise<AdminAnswer<T>> {
  let response: Response;
  try {
    response = await fetch(getApiUrl(path), {
      method: options.method ?? 'GET',
      headers: headers(options.body !== undefined),
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    return { ok: false, error: NO_CONNECTION_MESSAGE, offline: true, status: 0 };
  }
  const text = await response.text().catch(() => '');
  if (!response.ok) {
    // 401: AuthContext asks the server whether the session is over (as adminApi does).
    if (response.status === 401) sessionEvents.emitUnauthorized();
    const parsed = parseJsonBody(text);
    if (options.bodyOnFailure && options.bodyOnFailure(parsed)) {
      return { ok: true, data: parsed as T };
    }
    return { ok: false, error: failureMessage(response.status, text, options.fallback), offline: false, status: response.status };
  }
  const parsed = parseJsonBody(text);
  if (parsed === null) {
    return { ok: false, error: `${options.fallback} (unexpected answer)`, offline: false, status: response.status };
  }
  return { ok: true, data: parsed as T };
}

// ── Lists ──

export function getCentralNotifications(
  filters: CentralNotificationFilters,
  page: number,
): Promise<AdminAnswer<PagedAnswer<CentralNotification>>> {
  return call(`/admin/GET/central-notifications${centralQuery(filters, page)}`, {
    fallback: "Couldn't load central notifications",
  });
}

export function getUserNotificationsPage(
  filters: UserNotificationFilters,
  page: number,
): Promise<AdminAnswer<PagedAnswer<UserNotificationRow>>> {
  return call(`/admin/GET/user-notifications${userNotificationsQuery(filters, page)}`, {
    fallback: "Couldn't load user notifications",
  });
}

// ── Push monitoring ──

const hasStatus = (parsed: unknown) =>
  !!parsed && typeof parsed === 'object' && typeof (parsed as { status?: unknown }).status === 'string';

export function getPushServerHealth(): Promise<AdminAnswer<PushServerHealth>> {
  return call('/notifications/health', { fallback: "Couldn't check the notifications server", bodyOnFailure: hasStatus });
}

export function getPushGatewayHealth(): Promise<AdminAnswer<PushGatewayHealth>> {
  return call('/notifications/gorush-health', { fallback: "Couldn't check the push gateway", bodyOnFailure: hasStatus });
}

export function getPushStats(): Promise<AdminAnswer<PushStats>> {
  return call('/notifications/stats', { fallback: "Couldn't load push counts" });
}

// ── Push devices ──

export async function getPushDevices(): Promise<AdminAnswer<{ devices: PushDevice[]; stats: PushDeviceStats | null }>> {
  const answer = await call<{ devices?: unknown; stats?: PushDeviceStats }>('/admin/push-devices', {
    fallback: "Couldn't load push devices",
  });
  if (!answer.ok) return answer;
  return { ok: true, data: { devices: usableDevices(answer.data.devices), stats: answer.data.stats ?? null } };
}

export function setPushDeviceActive(
  id: string,
  active: boolean,
): Promise<AdminAnswer<{ success: boolean; message?: string }>> {
  return call(`/admin/push-devices/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: { action: active ? 'reactivate' : 'deactivate' },
    fallback: active ? "Couldn't turn the device back on" : "Couldn't turn the device off",
  });
}

export function deletePushDevice(id: string): Promise<AdminAnswer<{ success: boolean; message?: string }>> {
  return call(`/admin/push-devices/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    fallback: "Couldn't delete the device",
  });
}

export function sendTestPush(id: string): Promise<AdminAnswer<{ success: boolean; message?: string }>> {
  return call(`/admin/push-devices/${encodeURIComponent(id)}/test`, {
    method: 'POST',
    fallback: "Couldn't send the test notification",
  });
}
