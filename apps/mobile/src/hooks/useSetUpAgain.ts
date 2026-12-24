// apps/mobile/src/hooks/useSetUpAgain.ts
// Whether the signed-in person still has to set up the authenticator again after a backup code
// (utils/setUpAgain.ts). Read when the screen mounts and each time the app comes back to the
// front; a failed read keeps what was shown.

import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import type { SetUpAgainStatus } from '@firstline/shared/2fa';
import { getApiUrl } from '../config';
import { TokenStorage } from '../services/TokenStorage';
import { loadSetUpAgain } from '../utils/setUpAgain';

export function useSetUpAgain(enabled: boolean): {
  status: SetUpAgainStatus | null;
  refresh: () => Promise<void>;
} {
  const [status, setStatus] = useState<SetUpAgainStatus | null>(null);

  const refresh = useCallback(async () => {
    const token = TokenStorage.getAuthToken();
    if (!token) return;
    const read = await loadSetUpAgain(getApiUrl(), token);
    if (read.ok) setStatus(read.status);
  }, []);

  useEffect(() => {
    if (!enabled) {
      setStatus(null);
      return;
    }
    void refresh();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => sub.remove();
  }, [enabled, refresh]);

  return { status, refresh };
}
