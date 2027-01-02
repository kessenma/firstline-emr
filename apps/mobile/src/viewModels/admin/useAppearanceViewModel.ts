// apps/mobile/src/viewModels/admin/useAppearanceViewModel.ts
//
// The phone's Appearance admin section (admin parity M6d), as the web's view model
// (sections/organization/AppearanceViewModel.ts): load the profile, edit the two colours and
// the patient page switch with a live preview, save (asking first when a colour is close to a
// status colour that wasn't saved before), reset to Firstline's colours, and upload or remove
// each of the three logos.
//
// After a save or a logo change the phone's copy of the organization profile is fetched again,
// so this phone takes the new colours and logo at once (other phones on their next open).

import { useCallback, useEffect, useMemo, useState } from 'react';
import { orgTheme, type OrgTheme } from '@firstline/shared/org';
import {
  EMPTY_APPEARANCE_FORM,
  formChanged,
  formFromProfile,
  normalizedPicks,
  resetPending as isResetPending,
  warningsKey,
  type AppearanceForm,
  type AppearanceProfile,
  type LogoSlot,
} from '../../utils/admin/appearance';
import {
  fieldErrorsOf,
  loadAppearance,
  removeLogo as removeLogoCall,
  saveColors,
  uploadLogo as uploadLogoCall,
} from '../../utils/admin/appearanceApi';
import type { PickedFile } from '../../utils/admin/orgAdminRequest';
import { assertUploadAllowed } from '../../services/demoUploads';
import { orgProfileStore } from '../../services/OrgProfileService';

export type AppearanceNotice = { kind: 'saved' | 'error'; text: string };

export interface AppearanceViewModel {
  loading: boolean;
  loadError: string | null;
  profile: AppearanceProfile | null;
  form: AppearanceForm;
  setForm: (patch: Partial<AppearanceForm>) => void;
  /** "Reset to Firstline defaults": clears both picks; Save applies it. Logos stay. */
  reset: () => void;
  resetPending: boolean;
  theme: OrgTheme;
  picked: boolean;
  errors: Record<string, string>;
  changed: boolean;
  /** Save; asks first (confirming) when a colour is close to a status colour not saved before. */
  save: () => void;
  confirming: boolean;
  confirmSave: () => void;
  cancelConfirm: () => void;
  saving: boolean;
  suggested: string[];
  paddedNotice: boolean;
  wideNotice: boolean;
  uploadLogo: (file: PickedFile, slot: LogoSlot) => Promise<void>;
  uploadingLogo: LogoSlot | null;
  removeLogo: (slot: LogoSlot) => Promise<void>;
  removingLogo: LogoSlot | null;
  /** What the last action did, or why it failed. */
  notice: AppearanceNotice | null;
  reload: () => Promise<void>;
}

export function useAppearanceViewModel(): AppearanceViewModel {
  const [profile, setProfile] = useState<AppearanceProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [form, setFormState] = useState<AppearanceForm>(EMPTY_APPEARANCE_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [suggested, setSuggested] = useState<string[]>([]);
  const [paddedNotice, setPaddedNotice] = useState(false);
  const [wideNotice, setWideNotice] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploading] = useState<LogoSlot | null>(null);
  const [removingLogo, setRemoving] = useState<LogoSlot | null>(null);
  const [notice, setNotice] = useState<AppearanceNotice | null>(null);

  /** Fetches the profile; `keepForm` leaves typed colours alone (after a logo change). */
  const fetchProfile = useCallback(async (keepForm: boolean) => {
    const result = await loadAppearance();
    if (result.ok) {
      setLoadError(null);
      setProfile(result.data.profile);
      setSuggested(result.data.suggestedColors);
      if (!keepForm) setFormState(formFromProfile(result.data.profile));
    } else if (!keepForm) {
      setLoadError(result.message);
    }
    setLoading(false);
  }, []);

  const reload = useCallback(() => fetchProfile(false), [fetchProfile]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const picks = useMemo(() => normalizedPicks(form), [form]);
  const theme = useMemo(() => orgTheme(picks.primary, picks.secondary), [picks.primary, picks.secondary]);
  const savedWarnings = useMemo(
    () => warningsKey(orgTheme(profile?.primaryColor ?? null, profile?.secondaryColor ?? null).warnings),
    [profile?.primaryColor, profile?.secondaryColor],
  );

  const followOnThisPhone = () => void orgProfileStore.refresh().catch(() => undefined);

  const doSave = useCallback(async () => {
    setSaving(true);
    setNotice(null);
    const result = await saveColors(form);
    setSaving(false);
    setConfirming(false);
    if (result.ok) {
      setErrors({});
      setNotice({ kind: 'saved', text: 'Colors and patient page setting saved.' });
      followOnThisPhone();
      await fetchProfile(false);
    } else {
      setErrors(fieldErrorsOf(result.body));
      setNotice({ kind: 'error', text: `Not saved: ${result.message}` });
    }
  }, [form, fetchProfile]);

  const save = useCallback(() => {
    if (theme.warnings.length > 0 && warningsKey(theme.warnings) !== savedWarnings) setConfirming(true);
    else void doSave();
  }, [theme.warnings, savedWarnings, doSave]);

  const uploadLogo = useCallback(
    async (file: PickedFile, slot: LogoSlot) => {
      setNotice(null);
      try {
        // A demo server: the file isn't sent ("Not available in the demo").
        assertUploadAllowed();
      } catch (error) {
        setNotice({ kind: 'error', text: error instanceof Error ? error.message : 'Logo not uploaded.' });
        return;
      }
      setUploading(slot);
      const result = await uploadLogoCall(file, slot);
      setUploading(null);
      if (!result.ok) {
        setNotice({ kind: 'error', text: `Logo not uploaded: ${result.message}` });
        return;
      }
      if (slot === 'square') {
        setPaddedNotice(!!result.data.padded);
        setSuggested(result.data.suggestedColors ?? []);
      }
      if (slot === 'wide') setWideNotice(!!result.data.notWide);
      setNotice({ kind: 'saved', text: 'Logo uploaded. Pages and phones show it within a minute.' });
      followOnThisPhone();
      await fetchProfile(true);
    },
    [fetchProfile],
  );

  const removeLogo = useCallback(
    async (slot: LogoSlot) => {
      setNotice(null);
      setRemoving(slot);
      const result = await removeLogoCall(slot);
      setRemoving(null);
      if (!result.ok) {
        setNotice({ kind: 'error', text: `Logo not removed: ${result.message}` });
        return;
      }
      if (slot === 'square') {
        setPaddedNotice(false);
        setSuggested([]);
      }
      if (slot === 'wide') setWideNotice(false);
      setNotice({
        kind: 'saved',
        text:
          slot === 'square'
            ? 'Logo removed. Pages show the Firstline mark again.'
            : 'Logo removed. Pages use the square logo there again.',
      });
      followOnThisPhone();
      await fetchProfile(true);
    },
    [fetchProfile],
  );

  return {
    loading,
    loadError,
    profile,
    form,
    setForm: (patch) => setFormState(f => ({ ...f, ...patch })),
    reset: () => setFormState(f => ({ ...f, primaryColor: '', secondaryColor: '' })),
    resetPending: isResetPending(form, profile),
    theme,
    picked: !!(picks.primary || picks.secondary),
    errors,
    changed: formChanged(form, profile),
    save,
    confirming,
    confirmSave: () => void doSave(),
    cancelConfirm: () => setConfirming(false),
    saving,
    suggested,
    paddedNotice,
    wideNotice,
    uploadLogo,
    uploadingLogo,
    removeLogo,
    removingLogo,
    notice,
    reload,
  };
}
