// apps/mobile/src/viewModels/admin/useOrganizationProfileViewModel.ts
//
// The phone's Organization Profile admin section (admin parity M6c), as the web's view model
// (sections/organization/OrganizationProfileViewModel.ts): load the profile from the admin
// route, the details form with the route's field errors, and the settings cards (Powered by,
// phones' code list, mission files, two-factor resets), each saved on its own. One save runs at
// a time. The "publish again" banner publishes the legal documents that carry old details.
//
// The organization profile is not synced to phones (admin-api-fixes P3B), so after every save
// the profile is read again from the route, and this phone's own copy (OrgProfileService: the
// name in headers, the code list) is fetched again; other phones follow on their next refresh.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { PhoneCodeList } from '@firstline/shared/org';
import { DEFAULT_MISSION_FILE_ACCESS, type MissionFileAccess } from '@firstline/shared/media';
import { DEFAULT_TWO_FACTOR_RESET_POLICY, type TwoFactorResetPolicy } from '@firstline/shared/2fa';
import {
  EMPTY_DETAILS,
  SAVED_NOTES,
  detailsBody,
  detailsChanged,
  detailsFromProfile,
  republishedText,
  type AdminOrgProfile,
  type DetailKey,
  type DetailsForm,
  type OrgSettingsCard,
} from '../../utils/admin/orgProfileAdmin';
import {
  loadOrgProfile,
  republishLegalDocuments,
  saveOrgProfile,
} from '../../utils/admin/orgProfileAdminApi';
import { orgProfileStore } from '../../services/OrgProfileService';

export type OrgBusy = Exclude<OrgSettingsCard, 'monthNames'> | 'republish';

export interface OrgNotice {
  /** The card the note belongs under. */
  card: OrgBusy;
  kind: 'saved' | 'error';
  text: string;
}

export interface OrganizationProfileViewModel {
  loading: boolean;
  /** Why the profile didn't load (no connection included); the cards then stay hidden. */
  loadError: string | null;
  profile: AdminOrgProfile | null;
  documentsWithOldDetails: number;
  reload: () => Promise<void>;

  details: DetailsForm;
  setDetail: (key: DetailKey, value: string) => void;
  /** Puts the form back to what is stored (the sheet's Cancel). */
  resetDetails: () => void;
  detailsDirty: boolean;
  /** The route's field errors of the last refused save, by field. */
  fieldErrors: Record<string, string>;
  /** Answers true when saved (the sheet then closes). */
  saveDetails: () => Promise<boolean>;

  showPoweredBy: boolean;
  setShowPoweredBy: (on: boolean) => void;
  poweredByChanged: boolean;
  savePoweredBy: () => Promise<void>;

  /** The stored list, or the one being saved while it goes. */
  phoneCodeList: PhoneCodeList;
  /** Saved as soon as it is picked, as on the web. */
  pickPhoneCodeList: (list: PhoneCodeList) => Promise<void>;

  missionFileAccess: MissionFileAccess;
  setMissionFileAccess: (v: MissionFileAccess) => void;
  missionFileAccessChanged: boolean;
  saveMissionFiles: () => Promise<void>;

  twoFactorResetPolicy: TwoFactorResetPolicy;
  setTwoFactorResetPolicy: (v: TwoFactorResetPolicy) => void;
  twoFactorResetPolicyChanged: boolean;
  saveTwoFactorResets: () => Promise<void>;

  republish: () => Promise<void>;

  /** Which save runs now, if any. */
  busy: OrgBusy | null;
  notice: OrgNotice | null;
}

export function useOrganizationProfileViewModel(): OrganizationProfileViewModel {
  const [profile, setProfile] = useState<AdminOrgProfile | null>(null);
  const [documentsWithOldDetails, setDocumentsWithOldDetails] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [details, setDetails] = useState<DetailsForm>(EMPTY_DETAILS);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [showPoweredBy, setShowPoweredBy] = useState(true);
  const [missionFileAccess, setMissionFileAccess] = useState<MissionFileAccess>(DEFAULT_MISSION_FILE_ACCESS);
  const [twoFactorResetPolicy, setTwoFactorResetPolicy] = useState<TwoFactorResetPolicy>(
    DEFAULT_TWO_FACTOR_RESET_POLICY,
  );
  const [pendingCodeList, setPendingCodeList] = useState<PhoneCodeList | null>(null);

  const [busy, setBusy] = useState<OrgBusy | null>(null);
  const busyRef = useRef(false);
  const [notice, setNotice] = useState<OrgNotice | null>(null);

  /** Takes a freshly read profile into every card. */
  const take = useCallback((p: AdminOrgProfile, oldDocs: number) => {
    setProfile(p);
    setDocumentsWithOldDetails(oldDocs);
    setDetails(detailsFromProfile(p));
    setShowPoweredBy(p.showPoweredBy);
    setMissionFileAccess(p.missionFileAccess);
    setTwoFactorResetPolicy(p.twoFactorResetPolicy);
  }, []);

  const reload = useCallback(async () => {
    setLoadError(null);
    const result = await loadOrgProfile();
    if (result.ok) take(result.data.profile, result.data.documentsWithOldDetails);
    else setLoadError(result.message);
    setLoading(false);
  }, [take]);

  useEffect(() => {
    void reload();
  }, [reload]);

  /**
   * One save at a time: runs `send`, notes the outcome under `card`, and on success reads the
   * profile again and refreshes this phone's copy. Answers whether it saved.
   */
  const run = useCallback(
    async (
      card: OrgBusy,
      send: () => Promise<{ ok: boolean; message?: string }>,
      saved: string | (() => string),
    ) => {
      if (busyRef.current) return false;
      busyRef.current = true;
      setBusy(card);
      setNotice(null);
      const outcome = await send();
      if (outcome.ok) {
        setNotice({ card, kind: 'saved', text: typeof saved === 'function' ? saved() : saved });
        const again = await loadOrgProfile();
        if (again.ok) take(again.data.profile, again.data.documentsWithOldDetails);
        void orgProfileStore.refresh().catch(() => undefined);
      } else {
        setNotice({ card, kind: 'error', text: outcome.message ?? 'Something went wrong.' });
      }
      busyRef.current = false;
      setBusy(null);
      return outcome.ok;
    },
    [take],
  );

  const saveDetails = useCallback(
    () =>
      run(
        'details',
        async () => {
          const result = await saveOrgProfile(detailsBody(details));
          if (result.ok) {
            setFieldErrors({});
            return { ok: true };
          }
          setFieldErrors(result.fieldErrors);
          return { ok: false, message: `Not saved: ${result.message}` };
        },
        SAVED_NOTES.details,
      ),
    [run, details],
  );

  const saveOne = useCallback(
    (card: Exclude<OrgBusy, 'details' | 'republish'>, patch: Record<string, unknown>) =>
      run(
        card,
        async () => {
          const result = await saveOrgProfile(patch);
          return result.ok ? { ok: true } : { ok: false, message: `Not saved: ${result.message}` };
        },
        SAVED_NOTES[card],
      ),
    [run],
  );

  const pickPhoneCodeList = useCallback(
    async (list: PhoneCodeList) => {
      if (!profile || list === (pendingCodeList ?? profile.phoneCodeList) || busyRef.current) return;
      setPendingCodeList(list);
      await saveOne('phoneCodeList', { phoneCodeList: list });
      setPendingCodeList(null);
    },
    [profile, pendingCodeList, saveOne],
  );

  const republish = useCallback(async () => {
    let count = 0;
    await run(
      'republish',
      async () => {
        const result = await republishLegalDocuments();
        if (result.ok) {
          count = result.data.count;
          return { ok: true };
        }
        return { ok: false, message: `Not published: ${result.message}` };
      },
      // The note names how many were published, known once the call answered.
      () => republishedText(count),
    );
  }, [run]);

  return {
    loading,
    loadError,
    profile,
    documentsWithOldDetails,
    reload,
    details,
    setDetail: (key, value) => setDetails(d => ({ ...d, [key]: value })),
    resetDetails: () => {
      if (profile) setDetails(detailsFromProfile(profile));
      setFieldErrors({});
    },
    detailsDirty: detailsChanged(details, profile),
    fieldErrors,
    saveDetails,
    showPoweredBy,
    setShowPoweredBy,
    poweredByChanged: !!profile && showPoweredBy !== profile.showPoweredBy,
    savePoweredBy: async () => {
      await saveOne('patientPages', { showPoweredBy });
    },
    phoneCodeList: pendingCodeList ?? profile?.phoneCodeList ?? 'common',
    pickPhoneCodeList,
    missionFileAccess,
    setMissionFileAccess,
    missionFileAccessChanged: !!profile && missionFileAccess !== profile.missionFileAccess,
    saveMissionFiles: async () => {
      await saveOne('missionFiles', { missionFileAccess });
    },
    twoFactorResetPolicy,
    setTwoFactorResetPolicy,
    twoFactorResetPolicyChanged: !!profile && twoFactorResetPolicy !== profile.twoFactorResetPolicy,
    saveTwoFactorResets: async () => {
      await saveOne('twoFactorResets', { twoFactorResetPolicy });
    },
    republish,
    busy,
    notice,
  };
}
