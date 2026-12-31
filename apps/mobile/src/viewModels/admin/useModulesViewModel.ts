// apps/mobile/src/viewModels/admin/useModulesViewModel.ts
// The phone's Modules admin section (docs/features/org-modules/README.md, Phase 1): the preset,
// the module switches with who switched each one last, a switch and a preset. The calls and
// their wording are in utils/admin/modulesApi.ts.
//
// After a change this phone's copy of the organization profile is fetched again, so what a
// module shows or hides follows on this phone without a restart (other phones follow when the
// app comes to the front, at most once a minute).
import { useCallback, useEffect, useState } from 'react';
import { modulePreset, orgModule, type ModulePresetKey, type ModulesAdminResponse } from '@firstline/shared/modules';
import { getApiUrl } from '../../config';
import { TokenStorage } from '../../services/TokenStorage';
import { orgProfileStore } from '../../services/OrgProfileService';
import type { AdminCallDeps } from '../../utils/admin/betaFeaturesApi';
import { applyPreset as postPreset, loadModules, setModule as postSwitch } from '../../utils/admin/modulesApi';

function deps(): AdminCallDeps {
  return { fetch, apiUrl: getApiUrl, token: TokenStorage.getAuthToken() };
}

const sentence = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

export interface ModulesViewModel {
  loading: boolean;
  loadError: string | null;
  data: ModulesAdminResponse | null;
  /** The module being switched, or the preset being applied, right now. */
  changingKey: string | null;
  applyingPreset: ModulePresetKey | null;
  /** What the last change did, or why it failed: one line under the list. */
  notice: string | null;
  reload: () => Promise<void>;
  setEnabled: (key: string, enabled: boolean) => Promise<void>;
  applyPreset: (preset: ModulePresetKey) => Promise<void>;
}

export function useModulesViewModel(): ModulesViewModel {
  const [data, setData] = useState<ModulesAdminResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [changingKey, setChangingKey] = useState<string | null>(null);
  const [applyingPreset, setApplyingPreset] = useState<ModulePresetKey | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoadError(null);
    try {
      setData(await loadModules(deps()));
    } catch (e) {
      setLoadError(sentence(e, "Couldn't load the modules."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  /** The change is made: bring this phone's profile up to date, never reading as "Not changed". */
  const followOnThisPhone = () => orgProfileStore.refresh().catch(() => undefined);

  const setEnabled = useCallback(async (key: string, enabled: boolean) => {
    setChangingKey(key);
    setNotice(null);
    try {
      setData(await postSwitch(deps(), key, enabled));
      setNotice(`${orgModule(key)?.title ?? 'The module'} is now ${enabled ? 'on' : 'off'} for everyone.`);
      await followOnThisPhone();
    } catch (e) {
      setNotice(`Not changed. ${sentence(e, 'Something went wrong.')}`);
    } finally {
      setChangingKey(null);
    }
  }, []);

  const applyPreset = useCallback(async (preset: ModulePresetKey) => {
    setApplyingPreset(preset);
    setNotice(null);
    try {
      setData(await postPreset(deps(), preset));
      setNotice(`${modulePreset(preset)?.title ?? 'The preset'} is applied for everyone.`);
      await followOnThisPhone();
    } catch (e) {
      setNotice(`Not changed. ${sentence(e, 'Something went wrong.')}`);
    } finally {
      setApplyingPreset(null);
    }
  }, []);

  return { loading, loadError, data, changingKey, applyingPreset, notice, reload, setEnabled, applyPreset };
}
