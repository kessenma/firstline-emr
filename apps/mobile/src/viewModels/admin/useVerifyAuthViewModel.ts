// apps/mobile/src/viewModels/admin/useVerifyAuthViewModel.ts
// ViewModel for Admin › Verify Auth Migration on the phone (admin-parity M5a): the health
// snapshot, plus the 2FA code and Zitadel checks that now run in the app, as on the web tool
// (components/verify-auth/VerifyAuthPanel.tsx). The passkey check stays in the system
// browser, where passkeys work. Every call needs a connection and says so (D6).

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  checkTotp,
  checkZitadel,
  getAuthMigrationStatus,
  type AuthMigrationStatus,
} from '../../utils/admin/serviceAdminApi';
import { canCheckTotp, cleanTotpCode, totpResult, zitadelResult, type CheckState } from '../../utils/admin/verifyAuth';

export interface CheckOutcome {
  state: CheckState;
  message: string | null;
}

const IDLE: CheckOutcome = { state: 'idle', message: null };

export function useVerifyAuthViewModel() {
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Health snapshot
  const [status, setStatus] = useState<AuthMigrationStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);

  const fetchStatus = useCallback(async () => {
    setLoading(true);
    const answer = await getAuthMigrationStatus();
    if (!mounted.current) return;
    if (answer.ok) {
      setStatus(answer.data);
      setError(null);
      setOffline(false);
    } else {
      setError(answer.error);
      setOffline(answer.offline);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus]);

  // 2FA code check
  const [email, setEmail] = useState('');
  const [code, setCodeState] = useState('');
  const [totp, setTotp] = useState<CheckOutcome>(IDLE);
  const setCode = useCallback((typed: string) => setCodeState(cleanTotpCode(typed)), []);

  const runTotp = useCallback(async () => {
    if (!canCheckTotp(email, code)) return;
    setTotp({ state: 'running', message: null });
    const answer = await checkTotp(email, code);
    if (!mounted.current) return;
    if (answer.ok) setTotp(totpResult(answer.data));
    else setTotp({ state: 'fail', message: answer.offline ? `No connection. ${answer.error}` : answer.error });
    // A code that worked is used up (the route spends it, as sign-in does): clear the box.
    setCodeState('');
  }, [email, code]);

  // Zitadel check
  const [zitadel, setZitadel] = useState<CheckOutcome>(IDLE);
  const runZitadel = useCallback(async () => {
    setZitadel({ state: 'running', message: null });
    const answer = await checkZitadel();
    if (!mounted.current) return;
    if (answer.ok) setZitadel(zitadelResult(answer.data));
    else setZitadel({ state: 'fail', message: answer.offline ? `No connection. ${answer.error}` : answer.error });
  }, []);

  return {
    status,
    loading,
    error,
    offline,
    fetchStatus,
    email,
    setEmail,
    code,
    setCode,
    canRunTotp: canCheckTotp(email, code) && totp.state !== 'running',
    totp,
    runTotp,
    zitadel,
    runZitadel,
  };
}
