// apps/mobile/src/viewModels/admin/usePendingAdminCreatedViewModel.ts
//
// Create user's list of admin-created accounts whose owner has not set them up yet, with a
// follow-up email (a new link and code for 24 hours), as the web's "Pending Admin-Created
// Accounts" card (shared/PendingAdminCreatedUsers.tsx). Admin parity M1b.
// GET /api/admin-signup/pending-users, POST /api/admin-signup/send-follow-up. Online only:
// the list is server data (D6), so offline it says so.

import { useCallback, useState } from 'react';
import { fetchPendingAdminCreated, sendFollowUpEmail } from '../../utils/admin/userSectionsApi';
import type { PendingAdminCreatedUser } from '../../types/admin';

export type FollowUpResult = { ok: true } | { ok: false; message: string };

export function usePendingAdminCreatedViewModel() {
  const [users, setUsers] = useState<PendingAdminCreatedUser[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sendingId, setSendingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    const result = await fetchPendingAdminCreated();
    setIsLoading(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setUsers(Array.isArray(result.data.pendingUsers) ? result.data.pendingUsers : []);
    setLoaded(true);
  }, []);

  const sendFollowUp = useCallback(
    async (userId: string): Promise<FollowUpResult> => {
      setSendingId(userId);
      const result = await sendFollowUpEmail(userId);
      setSendingId(null);
      if (!result.ok) return { ok: false, message: result.message };
      // The list shows the new "email sent" time and the follow-up count.
      void load();
      return { ok: true };
    },
    [load],
  );

  return { users, loaded, isLoading, error, sendingId, load, sendFollowUp };
}
