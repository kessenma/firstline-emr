// apps/mobile/src/utils/admin/chartAccessApi.ts
//
// The calls behind the phone's Chart Access Record section (admin parity M6b), the same routes
// as the web's (sections/chart-access/ChartAccessRecordViewModel.ts):
//
//   GET  /api/admin/GET/chart-access?...&page=&limit=&people=1   → a page of the record
//   GET  /api/admin/GET/chart-access?...&format=csv               → the filtered record as CSV
//   GET  /api/admin/GET/chart-looks                               → { looks } running now
//   POST /api/admin/POST/end-chart-look           { lookId, reason }
//   POST /api/admin/POST/chart-access-retention   { days }
//
// The record is kept on the server only, so each call needs a connection; status 0 means no
// answer, which the view says plainly (D6). Every call answers a result instead of throwing.

import { TokenStorage } from '../../services/TokenStorage';
import { getApiUrl } from '../../config';
import { sessionEvents } from '../../services/sessionEvents';
import { failureMessage, NO_CONNECTION_MESSAGE } from '../apiFailure';
import { adminRequest, type AdminResult } from './userSectionsApi';
import {
  chartAccessCsvPath,
  chartAccessPagePath,
  readAdminLooks,
  readChartAccessPage,
  type AdminLook,
  type ChartAccessFilters,
  type ChartAccessPage,
} from './chartAccess';

export type { AdminResult };

export async function fetchChartAccessPage(
  filters: ChartAccessFilters,
  page: number,
): Promise<AdminResult<ChartAccessPage>> {
  const result = await adminRequest<unknown>(
    chartAccessPagePath(filters, page),
    {},
    'Could not load the chart access record',
  );
  return result.ok ? { ok: true, data: readChartAccessPage(result.data) } : result;
}

export async function fetchChartLooks(): Promise<AdminResult<AdminLook[]>> {
  const result = await adminRequest<unknown>('/admin/GET/chart-looks', {}, 'Could not load the 24-hour looks');
  return result.ok ? { ok: true, data: readAdminLooks(result.data) } : result;
}

export function endChartLook(lookId: string, reason: string): Promise<AdminResult<unknown>> {
  return adminRequest<unknown>(
    '/admin/POST/end-chart-look',
    { method: 'POST', body: { lookId, reason: reason.trim() } },
    'Could not end the look',
  );
}

export function saveChartAccessRetention(
  days: number,
): Promise<AdminResult<{ retentionDays: number; removed: number }>> {
  return adminRequest<{ retentionDays: number; removed: number }>(
    '/admin/POST/chart-access-retention',
    { method: 'POST', body: { days } },
    'Could not save the setting',
  );
}

/** The CSV text of the whole filtered record, read with the admin's token. */
export async function fetchChartAccessCsv(filters: ChartAccessFilters): Promise<AdminResult<string>> {
  const headers: Record<string, string> = { Accept: 'text/csv' };
  const token = TokenStorage.getAuthToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let response: Response;
  try {
    response = await fetch(getApiUrl(chartAccessCsvPath(filters)), { method: 'GET', headers });
  } catch {
    return { ok: false, status: 0, message: NO_CONNECTION_MESSAGE };
  }
  const text = await response.text().catch(() => '');
  if (!response.ok) {
    if (response.status === 401) sessionEvents.emitUnauthorized();
    return {
      ok: false,
      status: response.status,
      message: failureMessage(response.status, text, 'Could not export the chart access record'),
    };
  }
  return { ok: true, data: text };
}
