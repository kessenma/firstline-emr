// apps/mobile/src/components/calls/useCallDirectoryOwner.ts
//
// Whose call-directory cache the sheet may read and write: the signed-in person on the
// active server (stores/useCallDirectoryStore).

import { useMemo } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { getActiveBaseUrl } from '../../config';
import { callDirectoryOwner } from '../../stores/useCallDirectoryStore';

export function useCallDirectoryOwner(): string | null {
  const { user } = useAuth();
  const userId = user?.id;
  return useMemo(() => callDirectoryOwner(getActiveBaseUrl(), userId), [userId]);
}
