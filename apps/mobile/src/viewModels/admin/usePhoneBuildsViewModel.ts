// apps/mobile/src/viewModels/admin/usePhoneBuildsViewModel.ts
// The phone's Phone Builds admin section (PRG10): loads GET /api/admin/GET/phone-builds through
// utils/admin/phoneBuildsApi.ts. Read-only: the minimum is a server setting.
import { useCallback, useEffect, useState } from 'react';
import type { PhoneBuildsReport } from '@firstline/shared/version';
import { getApiUrl } from '../../config';
import { TokenStorage } from '../../services/TokenStorage';
import { loadPhoneBuilds } from '../../utils/admin/phoneBuildsApi';

export function usePhoneBuildsViewModel() {
  const [report, setReport] = useState<PhoneBuildsReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setReport(await loadPhoneBuilds({ fetch, apiUrl: getApiUrl, token: TokenStorage.getAuthToken() }));
      setError(null);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'Could not load phone builds.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { report, loading, error, reload };
}
