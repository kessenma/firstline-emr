// apps/mobile/src/viewModels/admin/useBetaFeaturesViewModel.ts
// The phone's Beta features admin section (anesthesia plan D21, D22): the list with its
// switches, who switched each one last, and the organization's choice of limit table under the
// anesthesia record. The calls and their wording are in utils/admin/betaFeaturesApi.ts.
//
// After a switch the phone's copy of the organization profile takes the server's answer and is
// fetched again (orgProfileStore.betaFeaturesChanged), so the record shows or hides on this
// phone at once, without a restart.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ANESTHESIA_RECORD_FEATURE, type BetaFeatureState } from '@firstline/shared/beta-features';
import { limitChoiceProblem, toMs, type LimitSettings, type LimitTable } from '@firstline/shared/anesthesia';
import { getApiUrl } from '../../config';
import { TokenStorage } from '../../services/TokenStorage';
import { orgProfileStore } from '../../services/OrgProfileService';
import { tableOf, useLimitSettings } from '../../hooks/useAnesthesiaLimits';
import { newRecordId } from '../../utils/anesthesia/ids';
import type { LimitChoice } from '../../utils/anesthesia/limitChoice';
import {
  CLEARANCE_SAVED,
  loadBetaFeatures,
  loadClearanceSetting,
  loadLeadsSwitch,
  saveClearanceSetting,
  saveLeadsSwitch,
  saveLimitChoice,
  setBetaFeature,
  type AdminCallDeps,
} from '../../utils/admin/betaFeaturesApi';
import {
  LEADS_SWITCH_NOT_SAVED,
  LEADS_SWITCH_SAVED_OFF,
  LEADS_SWITCH_SAVED_ON,
  type ClearanceSettingResponse,
  type SurgeryClearanceRule,
} from '@firstline/shared/anesthesia';

function deps(): AdminCallDeps {
  return { fetch, apiUrl: getApiUrl, token: TokenStorage.getAuthToken() };
}

const sentence = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

export interface BetaFeaturesViewModel {
  loading: boolean;
  loadError: string | null;
  features: BetaFeatureState[];
  /** The key being switched right now, so only its switch waits. */
  changingKey: string | null;
  /** What the last switch did, or why it failed: one line under the list. */
  notice: string | null;
  reload: () => Promise<void>;
  setEnabled: (key: string, enabled: boolean) => Promise<void>;
  /** The limit table in use for the organization (null: the check is off), and who picked it. */
  limitChoice: LimitChoice;
  limitTable: LimitTable | null;
  savingLimit: boolean;
  limitError: string | null;
  /** Saves the choice for everyone. True when the server took it. */
  saveLimit: (settings: LimitSettings) => Promise<boolean>;
  clearLimitError: () => void;
  /**
   * The anesthesia record's settings (admin parity M5b), read while the record is on: which
   * clearances a patient needs before surgery, and the switch that lets a mission's anesthesia
   * lead change the drug list and the templates. Both are the server's answer, never kept here.
   */
  settingsLoading: boolean;
  settingsError: string | null;
  reloadSettings: () => Promise<void>;
  clearance: ClearanceSettingResponse | null;
  savingClearance: boolean;
  setClearance: (rule: SurgeryClearanceRule) => Promise<void>;
  /** The leads' switch as the server says it stands; null while that is not known. */
  leadsMayChange: boolean | null;
  savingLeads: boolean;
  setLeadsSwitch: (on: boolean) => Promise<void>;
  /** What the last of the two settings did, or why it was not saved. */
  settingsNotice: string | null;
}

export function useBetaFeaturesViewModel(): BetaFeaturesViewModel {
  const [features, setFeatures] = useState<BetaFeatureState[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [changingKey, setChangingKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saved, setSaved] = useState<LimitChoice | null>(null);
  const [savingLimit, setSavingLimit] = useState(false);
  const [limitError, setLimitError] = useState<string | null>(null);
  // The limit-table rows are read only while the anesthesia record is on.
  const anesthesiaOn = features.some((f) => f.key === ANESTHESIA_RECORD_FEATURE && f.enabled);
  const synced = useLimitSettings(anesthesiaOn);

  const reload = useCallback(async () => {
    setLoadError(null);
    try {
      setFeatures(await loadBetaFeatures(deps()));
    } catch (e) {
      setLoadError(sentence(e, "Couldn't load the beta features."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const setEnabled = useCallback(async (key: string, enabled: boolean) => {
    setChangingKey(key);
    setNotice(null);
    try {
      const next = await setBetaFeature(deps(), { key, enabled });
      setFeatures(next);
      const title = next.find((f) => f.key === key)?.title ?? 'The feature';
      setNotice(`${title} is now ${enabled ? 'on' : 'off'} for everyone.`);
      // The switch is made. Trouble bringing this phone's copy up to date must not read as
      // "Not changed": the copy has the server's answer already, and the next fetch repeats it.
      await orgProfileStore
        .betaFeaturesChanged(next.filter((f) => f.enabled).map((f) => f.key))
        .catch(() => undefined);
    } catch (e) {
      setNotice(`Not changed. ${sentence(e, 'Something went wrong.')}`);
    } finally {
      setChangingKey(null);
    }
  }, []);

  // What the server just answered shows at once; the synced row takes over when it arrives.
  const limitChoice = useMemo(() => {
    if (!saved) return synced.choice;
    return (toMs(saved.pickedAt) ?? 0) > (toMs(synced.choice.pickedAt) ?? 0) ? saved : synced.choice;
  }, [saved, synced.choice]);
  const limitTable = useMemo(() => tableOf(limitChoice.settings), [limitChoice]);
  const inUse = limitChoice.settings;

  const saveLimit = useCallback(async (settings: LimitSettings) => {
    // The screen asks first; this is the last gate. Nothing goes to the server that is empty
    // or that is the choice already in use.
    const problem = limitChoiceProblem(settings, inUse);
    if (problem) {
      setLimitError(problem);
      return false;
    }
    setSavingLimit(true);
    setLimitError(null);
    try {
      const { current } = await saveLimitChoice(deps(), settings, newRecordId());
      setSaved(
        current
          ? {
              settings: { tableId: current.tableId, ownRows: current.ownRows ?? [] },
              pickedByName: current.pickedByName,
              pickedAt: current.pickedAt,
            }
          : null,
      );
      return true;
    } catch (e) {
      setLimitError(sentence(e, "Couldn't save the choice."));
      return false;
    } finally {
      setSavingLimit(false);
    }
  }, [inUse]);

  // ── The two settings under the anesthesia record ──
  const [settingsLoading, setSettingsLoading] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [clearance, setClearanceState] = useState<ClearanceSettingResponse | null>(null);
  const [savingClearance, setSavingClearance] = useState(false);
  const [leadsMayChange, setLeadsMayChange] = useState<boolean | null>(null);
  const [savingLeads, setSavingLeads] = useState(false);
  const [settingsNotice, setSettingsNotice] = useState<string | null>(null);

  const reloadSettings = useCallback(async () => {
    setSettingsLoading(true);
    setSettingsError(null);
    try {
      const [rule, leads] = await Promise.all([loadClearanceSetting(deps()), loadLeadsSwitch(deps())]);
      setClearanceState(rule);
      setLeadsMayChange(leads);
    } catch (e) {
      setSettingsError(sentence(e, "Couldn't load the anesthesia settings."));
    } finally {
      setSettingsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (anesthesiaOn) void reloadSettings();
  }, [anesthesiaOn, reloadSettings]);

  const setClearance = useCallback(async (rule: SurgeryClearanceRule) => {
    setSavingClearance(true);
    setSettingsNotice(null);
    try {
      setClearanceState(await saveClearanceSetting(deps(), rule));
      setSettingsNotice(CLEARANCE_SAVED);
    } catch (e) {
      setSettingsNotice(`Not saved. ${sentence(e, 'Something went wrong.')}`);
    } finally {
      setSavingClearance(false);
    }
  }, []);

  const setLeadsSwitch = useCallback(async (on: boolean) => {
    setSavingLeads(true);
    setSettingsNotice(null);
    try {
      // What it is now is read back from the server, as on the web.
      setLeadsMayChange(await saveLeadsSwitch(deps(), on));
      setSettingsNotice(on ? LEADS_SWITCH_SAVED_ON : LEADS_SWITCH_SAVED_OFF);
    } catch {
      setSettingsNotice(LEADS_SWITCH_NOT_SAVED);
    } finally {
      setSavingLeads(false);
    }
  }, []);

  return {
    loading,
    loadError,
    features,
    changingKey,
    notice,
    reload,
    setEnabled,
    limitChoice,
    limitTable,
    savingLimit,
    limitError,
    saveLimit,
    clearLimitError: useCallback(() => setLimitError(null), []),
    settingsLoading,
    settingsError,
    reloadSettings,
    clearance,
    savingClearance,
    setClearance,
    leadsMayChange,
    savingLeads,
    setLeadsSwitch,
    settingsNotice,
  };
}
