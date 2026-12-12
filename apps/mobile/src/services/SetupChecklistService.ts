// apps/mobile/src/services/SetupChecklistService.ts
// Client for the admin setup checklist (same API as the web admin dashboard:
// apps/web/app/api/admin/{GET,POST}/setup-checklist). Timeouts through
// AbortController: Hermes has no AbortSignal.timeout().
import type { ChecklistAction, SetupChecklist } from '@firstline/shared/admin';
import { getApiUrl } from '../config';
import { storageUtils } from '../utils/storage';

export class SetupChecklistError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'SetupChecklistError';
    this.status = status;
  }
}

async function request(method: 'GET' | 'POST', endpoint: string, body?: unknown): Promise<SetupChecklist> {
  const token = storageUtils.getToken();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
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
    throw new SetupChecklistError(0, "Couldn't reach the server. Check your connection and try again.");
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
      (data && typeof data.message === 'string' && data.message) || 'Something went wrong. Try again.';
    throw new SetupChecklistError(response.status, message);
  }
  return data as SetupChecklist;
}

export const setupChecklistApi = {
  get: () => request('GET', '/admin/GET/setup-checklist'),
  act: (action: ChecklistAction) => request('POST', '/admin/POST/setup-checklist', action),
};
