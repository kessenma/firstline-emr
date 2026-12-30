// apps/mobile/src/viewModels/admin/useMissionRequestsViewModel.ts
// Mission Join Requests (docs/features/admin-parity, M3): reads the synced mission_requests
// with their users and missions (offline), sends a decision to the server.
// Docs: https://docs.firstline.care/admin/missions/

import { useCallback, useEffect, useMemo, useState } from 'react';
import { filterMissionRequests, type MissionRequestRow } from '@firstline/shared/admin';
import { usePowerSyncQuery } from '../../hooks/powersync';
import { TokenStorage } from '../../services/TokenStorage';
import { getApiUrl } from '../../config';
import { readFailure, NO_CONNECTION_MESSAGE } from '../../utils/apiFailure';
import {
  MISSION_REQUESTS_SQL,
  countByStatus,
  missionRequestFromRow,
  reviewRequestBody,
  settledReviewIds,
  statusAfter,
  withPendingReviews,
  type MissionRequestFilter,
  type MissionRequestSqlRow,
  type PendingReview,
  type ReviewAction,
} from '../../utils/admin/missionRequests';

export type MissionRequestItem = MissionRequestRow & { waitingForSync: boolean };

/** What a review answered: done, or the sentence to show. */
export type ReviewOutcome = { ok: true } | { ok: false; message: string };

export function useMissionRequestsViewModel() {
  const query = usePowerSyncQuery<MissionRequestSqlRow>(MISSION_REQUESTS_SQL, []);
  const [filter, setFilter] = useState<MissionRequestFilter>('pending');
  const [searchTerm, setSearchTerm] = useState('');
  const [processingId, setProcessingId] = useState<string | null>(null);
  // Decisions the server took that sync has not brought back yet (cleared once it has).
  const [pendingReviews, setPendingReviews] = useState<Record<string, PendingReview>>({});

  const queryData = query.data;
  const synced = useMemo(() => (queryData ?? []).map(missionRequestFromRow), [queryData]);

  useEffect(() => {
    const settled = settledReviewIds(synced, pendingReviews);
    if (settled.length === 0) return;
    setPendingReviews((prev) => {
      const next = { ...prev };
      for (const id of settled) delete next[id];
      return next;
    });
  }, [synced, pendingReviews]);

  const allRequests: MissionRequestItem[] = useMemo(
    () => withPendingReviews(synced, pendingReviews),
    [synced, pendingReviews],
  );
  const counts = useMemo(() => countByStatus(allRequests), [allRequests]);
  const requests = useMemo(
    () => filterMissionRequests(allRequests, filter, searchTerm),
    [allRequests, filter, searchTerm],
  );

  const review = useCallback(
    async (requestId: string, action: ReviewAction, notes?: string): Promise<ReviewOutcome> => {
      const token = TokenStorage.getAuthToken();
      if (!token) return { ok: false, message: 'You are signed out. Sign in again and retry.' };
      setProcessingId(requestId);
      try {
        let res: Response;
        try {
          res = await fetch(getApiUrl('/admin/POST/review-mission-request'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify(reviewRequestBody(requestId, action, notes)),
          });
        } catch {
          return { ok: false, message: NO_CONNECTION_MESSAGE };
        }
        if (!res.ok) {
          return { ok: false, message: await readFailure(res, 'Could not review the request') };
        }
        const trimmed = (notes ?? '').trim();
        setPendingReviews((prev) => ({
          ...prev,
          [requestId]: { status: statusAfter(action), reviewNotes: trimmed || null },
        }));
        return { ok: true };
      } finally {
        setProcessingId(null);
      }
    },
    [],
  );

  return {
    requests,
    counts,
    total: allRequests.length,
    isLoading: query.data === undefined && !query.error,
    error: query.error ? 'The join requests on this phone could not be read.' : null,
    refetch: query.refetch,
    filter,
    setFilter,
    searchTerm,
    setSearchTerm,
    processingId,
    review,
  };
}
