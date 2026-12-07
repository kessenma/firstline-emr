// apps/mobile/src/hooks/useServerCheck.ts
//
// Normalize an address, ask it whether it's a Firstline server, keep the answer for the
// confirm card. Shared by the first-open screen, Settings → Server and connect links.

import { useCallback, useRef, useState } from 'react';
import { checkServer } from '../services/ServerCheckService';
import { normalizeServerAddress } from '../utils/serverAddress';
import type { ServerCheckResult } from '../utils/serverCheck';
import type { UsableServer } from '../services/ServerSwitchService';

export type ServerCheckState =
  | { status: 'idle' }
  | { status: 'checking'; baseUrl: string }
  | { status: 'usable'; server: UsableServer }
  | { status: 'problem'; message: string; baseUrl: string | null };

export function useServerCheck() {
  const [state, setState] = useState<ServerCheckState>({ status: 'idle' });
  // Only the latest check may update the state (a slow answer for an old address can't).
  const latest = useRef(0);

  const check = useCallback(async (address: string): Promise<ServerCheckResult | null> => {
    const id = ++latest.current;
    const normalized = normalizeServerAddress(address);
    if (!normalized.ok) {
      setState({ status: 'problem', message: normalized.reason, baseUrl: null });
      return null;
    }
    setState({ status: 'checking', baseUrl: normalized.baseUrl });
    const result = await checkServer(normalized.baseUrl);
    if (id !== latest.current) return null;
    if (result.kind === 'firstline' || result.kind === 'firstline_older') {
      setState({ status: 'usable', server: result });
    } else {
      setState({ status: 'problem', message: result.message, baseUrl: result.baseUrl });
    }
    return result;
  }, []);

  const reset = useCallback(() => {
    latest.current++;
    setState({ status: 'idle' });
  }, []);

  return { state, check, reset };
}
