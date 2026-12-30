// apps/mobile/src/viewModels/admin/useServerSetupViewModel.ts
//
// The phone's Server Setup admin section (admin parity M6c), as the web's view models
// (sections/server-setup/ServerSetupViewModel.ts, EncryptionCard.tsx, DiagnosticReport.tsx and
// coolify/useCoolifyLinks.ts): every setting with the filters, the checks with "Check again",
// the version, stored-file encryption with its job's buttons (looked at again every 10 s while
// the job runs and the section is open), the diagnostic report, and Coolify's links.
// Read from the admin routes when the section opens; nothing is synced (plan D6).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CoolifyLinks } from '@firstline/shared/server-config';
import {
  setupSummary,
  visibleFeatures,
  type EncryptionStatus,
  type JobAction,
  type ServerSetupData,
  type ServerSetupFilter,
} from '../../utils/admin/serverSetup';
import {
  loadEncryptionStatus,
  loadServerReport,
  loadServerSetup,
  sendEncryptionAction,
} from '../../utils/admin/serverSetupApi';
import { getServerLinks } from '../../utils/admin/serviceAdminApi';

export const ENCRYPTION_POLL_MS = 10_000;

export function useServerSetupViewModel() {
  const [data, setData] = useState<ServerSetupData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [filter, setFilter] = useState<ServerSetupFilter>('all');
  const [coolify, setCoolify] = useState<CoolifyLinks | null>(null);

  const load = useCallback(async () => {
    setChecking(true);
    const result = await loadServerSetup();
    if (result.ok) {
      setData(result.data);
      setLoadError(null);
    } else {
      setLoadError(result.message);
    }
    setChecking(false);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
    void getServerLinks().then(answer => {
      if (answer.ok) setCoolify(answer.data.coolify ?? null);
    });
  }, [load]);

  const summary = useMemo(() => setupSummary(data?.features ?? []), [data]);
  const shown = useMemo(() => visibleFeatures(data?.features ?? [], filter), [data, filter]);

  return {
    data,
    loading,
    loadError,
    /** "Check again": runs the checks once more (the whole answer is read again). */
    checkAgain: load,
    checking,
    filter,
    setFilter,
    summary,
    visibleFeatures: shown,
    coolify,
  };
}

export function useEncryptionViewModel() {
  const [status, setStatus] = useState<EncryptionStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<JobAction | null>(null);
  const busyRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const result = await loadEncryptionStatus();
    if (result.ok) {
      setStatus(result.data);
      setLoadError(null);
    } else {
      setLoadError(result.message);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // While the job runs, look again every 10 s (the web's refetchInterval), only while open.
  const running = status?.job.state === 'running';
  useEffect(() => {
    if (!running) return undefined;
    const timer = setInterval(() => void load(), ENCRYPTION_POLL_MS);
    return () => clearInterval(timer);
  }, [running, load]);

  const act = useCallback(async (action: JobAction) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(action);
    setError(null);
    const result = await sendEncryptionAction(action);
    if (result.ok) setStatus(result.data);
    else setError(result.message);
    busyRef.current = false;
    setBusy(null);
  }, []);

  return { status, loading, loadError, reload: load, busy, error, act };
}

export function useDiagnosticReportViewModel() {
  const [text, setText] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const build = useCallback(async () => {
    setLoading(true);
    setError(null);
    const result = await loadServerReport();
    if (result.ok) setText(result.data);
    else setError(result.message);
    setLoading(false);
  }, []);

  return { text, loading, error, build };
}
