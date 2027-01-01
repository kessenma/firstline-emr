// apps/mobile/src/screens/user-profile/useProfileViewModel.ts
import { useState, useEffect, useCallback, useRef } from 'react';
import { Alert, AppState } from 'react-native';
import { getApiUrl } from '../../config';
import { TokenStorage } from '../../services/TokenStorage';
import { useAuth } from '../../contexts/AuthContext';
import {
  accountTypeChangeAction,
  profilePatchBody,
  userAfterProfileSave,
} from '../../utils/profileSync';
import {
  fetchPendingRequests,
  profileSaveRefusal,
  removeOwnSpecialty as removeOwnSpecialtyRequest,
  sendChangeRequest,
  withdrawChangeRequest,
  withoutGatedFields,
  type PendingRequests,
  type SendRequestResult,
  type SimpleResult,
} from '../../utils/profileChangeRequests';
import type { AdminGatedProfileField, ProfileFormValuesBase } from '@firstline/shared/user';
import type { LanguageLevel, LanguageLevels } from '@firstline/shared/constants/knownLanguages';
import { withLanguageLevel } from '../../utils/knownLanguages';
import { errorForLog, serverAnswerError } from '../../utils/logSafe';

export interface ProfileFormValues extends ProfileFormValuesBase {
  /** A level for some languages (board voice-tinyasr Q12); sent like languages. */
  languageLevels?: LanguageLevels | null;
  city?: string;
  isAdmin?: boolean;
  googleId?: string;
  googleEmail?: string;
  googleImage?: string;
}

export interface UseProfileViewModelReturn {
  // State
  profile: ProfileFormValues | null;
  isLoading: boolean;
  isEditing: boolean;
  isSaving: boolean;
  error: string | null;

  // Form state
  formData: ProfileFormValues | null;

  // Actions
  setIsEditing: (editing: boolean) => void;
  updateFormData: (field: keyof ProfileFormValues, value: any) => void;
  handleSave: () => Promise<void>;
  handleCancel: () => void;
  refreshProfile: () => Promise<void>;

  // Specialty management
  addSpecialty: (specialty: string) => void;
  removeSpecialty: (specialty: string) => void;

  // Language management
  addLanguage: (language: string) => void;
  removeLanguage: (language: string) => void;
  setLanguageLevel: (language: string, level: LanguageLevel | null) => void;

  // Country management
  addCountry: (country: string) => void;
  removeCountry: (country: string) => void;

  // Account type and specialties (edge audit Phase 6): admins edit them in the form; everyone
  // else asks an admin with a change request.
  isAdmin: boolean;
  /** Open requests by field; empty for admins or when they couldn't be read. */
  pendingRequests: PendingRequests;
  submitChangeRequest: (
    field: AdminGatedProfileField,
    value: string | string[],
  ) => Promise<SendRequestResult>;
  /** Take back the open request for a field. */
  withdrawRequest: (field: AdminGatedProfileField) => Promise<SimpleResult>;
  /** Remove one of your own specialties (no admin needed). */
  removeOwnSpecialty: (specialty: string) => Promise<SimpleResult>;
  /** Changes whenever this screen wrote to the profile log (the history section reloads). */
  logRefreshKey: number;
}

export function useProfileViewModel(userId: string): UseProfileViewModelReturn {
  // State
  const [profile, setProfile] = useState<ProfileFormValues | null>(null);
  const [formData, setFormData] = useState<ProfileFormValues | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Fetch profile data
  const { user: authUser, updateUser } = useAuth();
  const isAdmin = authUser?.isAdmin === true;
  const [pendingRequests, setPendingRequests] = useState<PendingRequests>({});
  const hasProfileRef = useRef(false);
  const isEditingRef = useRef(false);
  isEditingRef.current = isEditing;

  // `quiet`: refresh behind the shown profile (no full-screen spinner), used when the account
  // changed elsewhere or the app comes back to the foreground.
  const fetchProfile = useCallback(async (options?: { quiet?: boolean }) => {
    const quiet = options?.quiet === true && hasProfileRef.current;
    try {
      if (!quiet) setIsLoading(true);
      setError(null);

      // Use auth token for API calls (not PowerSync token!)
      const token = TokenStorage.getAuthToken();

      if (!token) {
        throw new Error('No authentication token found');
      }

      console.log('📥 Fetching profile for user:', userId);
      const url = getApiUrl(`/user/${userId}`);
      console.log('🌐 Profile API URL:', url);

      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        console.error('❌ Failed to fetch profile:', response.status);
        throw new Error(`Failed to fetch profile: ${response.statusText}`);
      }

      const data = await response.json();
      console.log('✅ Profile fetched successfully');

      setProfile(data);
      hasProfileRef.current = true;
      // Never replace what the person is typing: a quiet refresh during an edit only updates
      // the loaded copy (Cancel then shows the fresh values).
      if (!isEditingRef.current) setFormData(data);
    } catch (err) {
      console.error('❌ Error fetching profile:', errorForLog(err));
      if (!quiet) {
        setError(err instanceof Error ? err.message : 'Failed to load profile');
      }
    } finally {
      if (!quiet) setIsLoading(false);
    }
  }, [userId]);

  // Open change requests (non-admins only). Left as they were when they can't be read.
  const loadPendingRequests = useCallback(async () => {
    if (isAdmin) {
      setPendingRequests({});
      return;
    }
    const token = TokenStorage.getAuthToken();
    if (!token) return;
    const pending = await fetchPendingRequests(getApiUrl(), token);
    if (pending) setPendingRequests(pending);
  }, [isAdmin]);

  // Initial load
  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  useEffect(() => {
    void loadPendingRequests();
  }, [loadPendingRequests, userId]);

  // The account type can change outside this screen (Settings -> Switch Account Type). The
  // screen stays mounted in its tab, so follow the signed-in user instead of showing the type
  // it loaded at first.
  const authAccountType: string | undefined = authUser?.accountType;
  useEffect(() => {
    const action = accountTypeChangeAction({
      authAccountType,
      loaded: profile,
      edited: formData,
      isEditing,
    });
    if (action === 'refetch') {
      void fetchProfile({ quiet: true });
    } else if (action === 'merge' && authAccountType) {
      setProfile(prev => (prev ? { ...prev, accountType: authAccountType as any } : prev));
      setFormData(prev => (prev ? { ...prev, accountType: authAccountType as any } : prev));
    }
    // Only a change of the signed-in user's type should trigger this, not every keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authAccountType]);

  // Changes made on the web or by an admin: refresh when the app comes back to the foreground.
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active' && !isEditingRef.current) {
        void fetchProfile({ quiet: true });
        // An admin may have approved or declined a request meanwhile.
        void loadPendingRequests();
      }
    });
    return () => sub.remove();
  }, [fetchProfile, loadPendingRequests]);

  // Update form data field
  const updateFormData = useCallback(
    (field: keyof ProfileFormValues, value: any) => {
      if (!formData) return;

      setFormData(prev => ({
        ...prev!,
        [field]: value,
      }));
    },
    [formData],
  );

  // Save profile changes
  const handleSave = useCallback(async () => {
    if (!formData || !profile) return;

    try {
      setIsSaving(true);
      setError(null);

      // Use auth token for API calls (not PowerSync token!)
      const token = TokenStorage.getAuthToken();

      if (!token) {
        throw new Error('No authentication token found');
      }

      console.log('💾 Saving profile changes...');

      // Account type and specialties are an admin's to change: a non-admin's form can't edit
      // them, and they are never sent from it (the server would refuse the whole save).
      const edited = profilePatchBody(profile, formData);
      const changes = isAdmin ? edited : withoutGatedFields(edited);
      if (Object.keys(changes).length === 0) {
        setIsEditing(false);
        return;
      }

      const patchUrl = getApiUrl(`/user/${userId}`);
      console.log('💾 Saving to API URL:', patchUrl);
      const response = await fetch(patchUrl, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        // Only what was changed in the form: sending every loaded value wrote stale ones back
        // (an account type switched in Settings after the screen loaded).
        body: JSON.stringify(changes),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error('❌ Failed to save profile:', response.status);
        let refusal: unknown = null;
        try {
          refusal = JSON.parse(errorText);
        } catch {
          refusal = null;
        }
        throw serverAnswerError(
          profileSaveRefusal(
            response.status,
            refusal,
            `Failed to save profile: ${response.statusText || response.status}`,
          ),
          response.status,
        );
      }

      const updatedProfile = await response.json();
      console.log('✅ Profile saved successfully');

      // The reply carries only some fields (no email, photo or admin flag): lay it over the
      // loaded profile instead of replacing it, or those disappear from the screen.
      const merged = { ...profile, ...updatedProfile };
      setProfile(merged);
      setFormData(merged);
      setIsEditing(false);

      // AuthContext keeps (and stores) the signed-in user the rest of the app reads (Home,
      // Settings, role colours): give it the saved values.
      if (authUser) {
        await updateUser(userAfterProfileSave(authUser, updatedProfile));
      }
    } catch (err) {
      console.error('❌ Error saving profile:', errorForLog(err));
      // Keep the form and what was typed: setting `error` replaced the whole screen with the
      // load-error view, and its Retry reloaded the profile over the edits.
      Alert.alert(
        'Could not save',
        err instanceof Error ? err.message : 'Failed to save profile',
      );
    } finally {
      setIsSaving(false);
    }
  }, [formData, profile, userId, authUser, updateUser, isAdmin]);

  const submitChangeRequest = useCallback(
    async (field: AdminGatedProfileField, value: string | string[]): Promise<SendRequestResult> => {
      const token = TokenStorage.getAuthToken();
      if (!token) {
        return { ok: false, message: 'Your session has ended. Sign in again, then try once more.' };
      }
      const result = await sendChangeRequest(getApiUrl(), token, field, value);
      if (result.ok) {
        setPendingRequests(prev => ({
          ...prev,
          [field]: result.request ?? {
            id: 'sent',
            fieldName: field,
            requestedValue: value,
            status: 'pending',
          },
        }));
      }
      return result;
    },
    [],
  );

  const [logRefreshKey, setLogRefreshKey] = useState(0);

  const withdrawRequest = useCallback(
    async (field: AdminGatedProfileField): Promise<SimpleResult> => {
      const open = pendingRequests[field];
      const token = TokenStorage.getAuthToken();
      if (!token) {
        return { ok: false, message: 'Your session has ended. Sign in again, then try once more.' };
      }
      if (!open || open.id === 'sent') {
        // Sent from here without an id in the reply: read the open ones first.
        await loadPendingRequests();
        return { ok: false, message: 'Reloaded your requests. Try once more.' };
      }
      const result = await withdrawChangeRequest(getApiUrl(), token, open.id);
      if (result.ok) {
        setPendingRequests(prev => {
          const next = { ...prev };
          delete next[field];
          return next;
        });
        setLogRefreshKey(k => k + 1);
      } else {
        // Reviewed meanwhile, perhaps: show what the server has now.
        void loadPendingRequests();
      }
      return result;
    },
    [pendingRequests, loadPendingRequests],
  );

  const removeOwnSpecialty = useCallback(
    async (specialty: string): Promise<SimpleResult> => {
      const token = TokenStorage.getAuthToken();
      if (!token) {
        return { ok: false, message: 'Your session has ended. Sign in again, then try once more.' };
      }
      const result = await removeOwnSpecialtyRequest(getApiUrl(), token, userId, specialty);
      if (!result.ok) return result;
      const list = result.doctorSpecialty;
      setProfile(prev => (prev ? { ...prev, doctorSpecialty: list } : prev));
      setFormData(prev => (prev ? { ...prev, doctorSpecialty: list } : prev));
      setLogRefreshKey(k => k + 1);
      if (authUser) {
        await updateUser(userAfterProfileSave(authUser, { doctorSpecialty: list }));
      }
      return { ok: true, message: result.message };
    },
    [userId, authUser, updateUser],
  );

  // Cancel editing
  const handleCancel = useCallback(() => {
    setFormData(profile); // Reset form data to original profile
    setIsEditing(false);
    setError(null);
  }, [profile]);

  // Refresh profile
  const refreshProfile = useCallback(async () => {
    await fetchProfile();
  }, [fetchProfile]);

  // Specialty management
  const addSpecialty = useCallback(
    (specialty: string) => {
      if (!formData) return;

      const currentSpecialties = formData.doctorSpecialty || [];
      if (!currentSpecialties.includes(specialty)) {
        updateFormData('doctorSpecialty', [...currentSpecialties, specialty]);
      }
    },
    [formData, updateFormData],
  );

  const removeSpecialty = useCallback(
    (specialty: string) => {
      if (!formData) return;

      const currentSpecialties = formData.doctorSpecialty || [];
      updateFormData(
        'doctorSpecialty',
        currentSpecialties.filter(s => s !== specialty),
      );
    },
    [formData, updateFormData],
  );

  // Language management
  const addLanguage = useCallback(
    (language: string) => {
      if (!formData) return;

      const currentLanguages = formData.languages || [];
      if (!currentLanguages.includes(language)) {
        updateFormData('languages', [...currentLanguages, language]);
      }
    },
    [formData, updateFormData],
  );

  const removeLanguage = useCallback(
    (language: string) => {
      if (!formData) return;

      const currentLanguages = formData.languages || [];
      if (currentLanguages.length > 1) {
        // Ensure at least one language remains
        updateFormData(
          'languages',
          currentLanguages.filter(l => l !== language),
        );
        // Its level goes with it.
        updateFormData('languageLevels', withLanguageLevel(formData.languageLevels, language, null));
      }
    },
    [formData, updateFormData],
  );

  const setLanguageLevel = useCallback(
    (language: string, level: LanguageLevel | null) => {
      if (!formData) return;
      updateFormData('languageLevels', withLanguageLevel(formData.languageLevels, language, level));
    },
    [formData, updateFormData],
  );

  // Country management
  const addCountry = useCallback(
    (country: string) => {
      if (!formData) return;

      const currentCountries = formData.countries || [];
      if (!currentCountries.includes(country)) {
        updateFormData('countries', [...currentCountries, country]);
      }
    },
    [formData, updateFormData],
  );

  const removeCountry = useCallback(
    (country: string) => {
      if (!formData) return;

      const currentCountries = formData.countries || [];
      if (currentCountries.length > 1) {
        // Ensure at least one country remains
        updateFormData(
          'countries',
          currentCountries.filter(c => c !== country),
        );
      }
    },
    [formData, updateFormData],
  );

  return {
    // State
    profile,
    isLoading,
    isEditing,
    isSaving,
    error,
    formData,

    // Actions
    setIsEditing,
    updateFormData,
    handleSave,
    handleCancel,
    refreshProfile,

    // Specialty management
    addSpecialty,
    removeSpecialty,

    // Language management
    addLanguage,
    removeLanguage,
    setLanguageLevel,

    // Country management
    addCountry,
    removeCountry,

    isAdmin,
    pendingRequests,
    submitChangeRequest,
    withdrawRequest,
    removeOwnSpecialty,
    logRefreshKey,
  };
}
