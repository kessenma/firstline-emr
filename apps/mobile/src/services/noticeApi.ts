// apps/mobile/src/services/noticeApi.ts
//
// One notice of the signed-in person's own (Phase 1 route GET /api/notifications/item/<id>,
// the list's item shape, 404 for anything that isn't theirs) and marking one read (the list's
// PATCH /api/notifications/<id>). A push tap loads its notice, marks it read and routes it
// like a list tap (utils/notifications/routePushTap.ts). Never throws.

import { apiClient } from './api';
import type { LoadNoticeResult, LoadedNotice } from '../utils/notifications/routePushTap';

export async function fetchNotice(notificationId: string): Promise<LoadNoticeResult> {
  const id = encodeURIComponent(notificationId);
  const res = await apiClient.get<{ notification?: LoadedNotice }>(`/api/notifications/item/${id}`);
  const notice = res.data?.notification;
  if (res.error || !notice || typeof notice !== 'object') return { ok: false, status: res.status };
  return { ok: true, notice };
}

export async function markNoticeRead(notificationId: string): Promise<boolean> {
  const id = encodeURIComponent(notificationId);
  const res = await apiClient.patch(`/api/notifications/${id}`, {});
  return !res.error;
}
