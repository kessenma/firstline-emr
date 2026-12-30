// apps/mobile/src/viewModels/admin/usePrivacySettingsViewModel.ts
//
// The phone's Privacy Settings admin section (admin parity M6a), as the web's view model:
// load the settings, save one change at a time, and show the value being saved while it goes.
// A refusal puts the old value back and says why in one line.
//
// After a save the phone's copy of the organization profile is fetched again, so this phone
// follows a new "Block screenshots" choice at once (other phones on their next open).

import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_PRIVACY_SETTINGS, type OrgPrivacySettings } from '@firstline/shared/org';
import { loadPrivacySettings, savePrivacySettings } from '../../utils/admin/privacySettingsApi';
import { orgProfileStore } from '../../services/OrgProfileService';

export const PRIVACY_SAVED_NOTE = 'Saved. The setting applies to everyone in your organization.';

export interface PrivacySettingsViewModel {
  loading: boolean;
  loadError: string | null;
  settings: OrgPrivacySettings;
  saving: boolean;
  /** What the last save did, or why it failed. */
  notice: { kind: 'saved' | 'error'; text: string } | null;
  reload: () => Promise<void>;
  save: (patch: Partial<OrgPrivacySettings>) => Promise<void>;
}

export function usePrivacySettingsViewModel(): PrivacySettingsViewModel {
  const [stored, setStored] = useState<OrgPrivacySettings>(DEFAULT_PRIVACY_SETTINGS);
  const [pending, setPending] = useState<Partial<OrgPrivacySettings> | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<PrivacySettingsViewModel['notice']>(null);
  const saving = useRef(false);

  const reload = useCallback(async () => {
    setLoadError(null);
    const result = await loadPrivacySettings();
    if (result.ok) setStored(result.data);
    else setLoadError(result.message);
    setLoading(false);
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const save = useCallback(async (patch: Partial<OrgPrivacySettings>) => {
    if (saving.current) return;
    saving.current = true;
    setPending(patch);
    setNotice(null);
    const result = await savePrivacySettings(patch);
    if (result.ok) {
      setStored(result.data);
      setNotice({ kind: 'saved', text: PRIVACY_SAVED_NOTE });
      void orgProfileStore.refresh().catch(() => undefined);
    } else {
      setNotice({ kind: 'error', text: `Not changed: ${result.message}` });
    }
    setPending(null);
    saving.current = false;
  }, []);

  return {
    loading,
    loadError,
    settings: pending ? { ...stored, ...pending } : stored,
    saving: pending !== null,
    notice,
    reload,
    save,
  };
}
