// apps/mobile/src/services/StaffBotService.ts
// Client for the staff bot (Telegram notices) API and GET /api/server-info.
// Every call has a timeout through AbortController: Hermes has no
// AbortSignal.timeout().
import type {
  DeliveryLogRow,
  StaffBotAdminAction,
  StaffBotAdminOverview,
  StaffBotLinkTokenResponse,
  StaffBotMe,
  StaffBotSettingsUpdate,
} from '@firstline/shared/staff-bot';
import type { MedGemmaServerInfo } from '@firstline/shared/medgemma';
import { getApiUrl } from '../config';
import { storageUtils } from '../utils/storage';
import { orgProfileStore } from './OrgProfileService';

/** GET /api/server-info (apps/web/app/api/server-info/route.ts). */
export interface ServerInfo {
  push: {
    /** False when this server can't send Apple push (most self-hosted servers). */
    apns: boolean;
  };
  staffBot: {
    available: boolean;
    botUsername: string | null;
    mode: 'bot_only' | 'push_first' | 'both' | null;
  };
  /**
   * MedGemma, an optional local model (docs/features/medgemma, D3): connected or not, the
   * admin's Hide switch, the requests on, Suggest now, the next batch. Absent on older servers,
   * which read as nothing connected (hooks/useMedGemma.ts).
   */
  medgemma?: MedGemmaServerInfo;
}

/** GET /api/staff-bot/go/<deliveryId>: where a Telegram notice points. */
export interface StaffBotGoTarget {
  /** Same values as the push data `type` the app routes taps on. */
  kind: string;
  path: string;
  notificationId: string | null;
  patientId: string | null;
}

export class StaffBotApiError extends Error {
  /** HTTP status, or 0 for a network error or timeout. */
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'StaffBotApiError';
    this.status = status;
  }
}

const DEFAULT_TIMEOUT_MS = 10000;

async function request<T>(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  endpoint: string,
  body?: unknown,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<T> {
  const token = storageUtils.getToken();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(getApiUrl(endpoint), {
      method,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch {
    throw new StaffBotApiError(
      0,
      "Couldn't reach the server. Check your connection and try again.",
    );
  } finally {
    clearTimeout(timer);
  }

  let data: any = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const message =
      (data && typeof data.error === 'string' && data.error) ||
      'Something went wrong. Try again.';
    throw new StaffBotApiError(response.status, message);
  }
  return data as T;
}

// ---------------------------------------------------------------------------
// Server info, cached for the app session per server
// ---------------------------------------------------------------------------

const serverInfoCache = new Map<string, ServerInfo>();
const serverInfoFetchedAt = new Map<string, number>();
const serverInfoInFlight = new Map<string, Promise<ServerInfo>>();

/** How long a fetched answer is used before asking again (ST-18): the same five minutes as
 * the org profile, so turning Telegram on for the org shows without relaunching the app. */
export const SERVER_INFO_MAX_AGE_MS = 5 * 60 * 1000;

/**
 * What this server can do (Apple push, Telegram). Cached per server for five minutes; a
 * failed fetch is not cached, and while a refresh fails the last answer is kept.
 */
export function getServerInfo(now: number = Date.now()): Promise<ServerInfo> {
  const key = getApiUrl();
  const cached = serverInfoCache.get(key);
  const fetchedAt = serverInfoFetchedAt.get(key) ?? 0;
  if (cached && now - fetchedAt < SERVER_INFO_MAX_AGE_MS) return Promise.resolve(cached);

  let pending = serverInfoInFlight.get(key);
  if (!pending) {
    pending = request<ServerInfo>('GET', '/server-info')
      .then(info => {
        serverInfoCache.set(key, info);
        serverInfoFetchedAt.set(key, Date.now());
        return info;
      })
      .catch(error => {
        if (cached) return cached;
        throw error;
      })
      .finally(() => {
        serverInfoInFlight.delete(key);
      });
    serverInfoInFlight.set(key, pending);
  }
  return pending;
}

/** The cached server info for the active server, if it was fetched already. */
export function getCachedServerInfo(): ServerInfo | null {
  return serverInfoCache.get(getApiUrl()) ?? null;
}

/**
 * Whether to use Apple push on this server. Only a server that says it has no
 * Apple key turns push off; if the question can't be answered (offline, older
 * server without /api/server-info), keep asking for push as before.
 *
 * Never on a demo server: it sends no push, so the app doesn't ask for permission or
 * register the device there (docs/features/demo-mode-contract.md, section 6).
 */
export async function serverSupportsApplePush(): Promise<boolean> {
  if (orgProfileStore.isDemo()) return false;
  try {
    const info = await getServerInfo();
    return info?.push?.apns !== false;
  } catch {
    return true;
  }
}

// ---------------------------------------------------------------------------
// Staff bot
// ---------------------------------------------------------------------------

export const staffBotApi = {
  getMe: () => request<StaffBotMe>('GET', '/staff-bot/me'),
  createLinkToken: () =>
    request<StaffBotLinkTokenResponse>('POST', '/staff-bot/link-token', {}),
  confirm: (tokenId: string, accept: boolean) =>
    request<unknown>('POST', '/staff-bot/confirm', { tokenId, accept }),
  setPaused: (paused: boolean) =>
    request<unknown>('PATCH', '/staff-bot/link', { paused }),
  disconnect: () => request<unknown>('DELETE', '/staff-bot/link'),
  sendTest: () => request<unknown>('POST', '/staff-bot/test', {}),
  resolveGo: (deliveryId: string) =>
    request<StaffBotGoTarget>(
      'GET',
      `/staff-bot/go/${encodeURIComponent(deliveryId)}`,
    ),
};

// ---------------------------------------------------------------------------
// Admin dashboard (admins only; 403 otherwise)
// ---------------------------------------------------------------------------

export const staffBotAdminApi = {
  getOverview: () => request<StaffBotAdminOverview>('GET', '/admin/staff-bot'),
  updateSettings: (update: StaffBotSettingsUpdate) =>
    request<StaffBotAdminOverview>('PATCH', '/admin/staff-bot', update),
  getDeliveries: (status?: string) =>
    request<{ deliveries: DeliveryLogRow[] }>(
      'GET',
      `/admin/staff-bot/deliveries?limit=200${
        status ? `&status=${encodeURIComponent(status)}` : ''
      }`,
    ),
  runAction: (action: StaffBotAdminAction, userIds: string[]) =>
    request<{ count: number }>('POST', '/admin/staff-bot/actions', {
      action,
      userIds,
    }),
};
