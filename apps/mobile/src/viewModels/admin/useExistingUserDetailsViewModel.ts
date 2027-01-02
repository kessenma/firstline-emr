// apps/mobile/src/viewModels/admin/useExistingUserDetailsViewModel.ts
// Admin → Existing Users → one person: the sheet's data and actions. Everything here reads or
// writes the server (none of it is synced), so each part has its own loading, error, empty and
// loaded state, and says when there is no connection. The calls and their bodies are in
// utils/admin/existingUserActions.ts; what an edit sends is utils/adminUserEdit.ts.

import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { adminApi } from '../../utils/admin/adminApi';
import {
  adminUserEdit,
  adminUserFormFromAnswer,
  type AdminUserForm,
} from '../../utils/adminUserEdit';
import {
  assignUserToMission,
  endUserSessions,
  fetchMissionChoices,
  fetchUserCallPage,
  fetchUserLicenses,
  fetchUserProfile,
  type AdminMissionChoice,
  type CallPage,
  type SessionKindChoice,
} from '../../utils/admin/existingUserActions';
import type { AdminLicense } from '../../utils/admin/medicalLicenseAnswer';
import {
  fetchProfileLogPage,
  initialLogState,
  profileLogReducer,
  type ProfileLogState,
} from '../../utils/profileLog';
import { getApiUrl } from '../../config';
import { TokenStorage } from '../../services/TokenStorage';
import { thrownText } from '../../utils/apiFailure';

/** One part of the sheet that loads from the server. */
export type Loadable<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; value: T };

export type LoadedProfile = AdminUserForm & { id: string; email: string };

export type SaveResult = { ok: true; changed: boolean } | { ok: false; message: string };

export interface CallHistoryState {
  calls: CallPage['calls'];
  nextCursor: string | null;
  loaded: boolean;
  loading: boolean;
  error: string | null;
}

const initialCalls: CallHistoryState = { calls: [], nextCursor: null, loaded: false, loading: false, error: null };

export interface ExistingUserDetailsViewModel {
  profile: Loadable<LoadedProfile>;
  loadProfile: () => Promise<void>;
  /** PATCH /api/user/{id} with the changed fields; the server's refusal comes back as text. */
  save: (edited: AdminUserForm) => Promise<SaveResult>;
  endSessions: (kind: SessionKindChoice) => Promise<void>;
  missions: Loadable<AdminMissionChoice[]>;
  loadMissions: () => Promise<void>;
  assignMission: (missionId: string) => Promise<void>;
  licenses: Loadable<AdminLicense[]>;
  loadLicenses: () => Promise<void>;
  calls: CallHistoryState;
  loadCalls: (cursor: string | null) => Promise<void>;
  log: ProfileLogState;
  loadLog: (cursor: string | null) => Promise<void>;
  /** The signed-in admin (the log says "you" for their own changes). */
  viewerId: string | null;
}

const failed = (err: unknown, fallback: string) => thrownText(err, fallback);

export function useExistingUserDetailsViewModel(userId: string | null): ExistingUserDetailsViewModel {
  const [profile, setProfile] = useState<Loadable<LoadedProfile>>({ status: 'idle' });
  const [missions, setMissions] = useState<Loadable<AdminMissionChoice[]>>({ status: 'idle' });
  const [licenses, setLicenses] = useState<Loadable<AdminLicense[]>>({ status: 'idle' });
  const [calls, setCalls] = useState<CallHistoryState>(initialCalls);
  const [log, dispatchLog] = useReducer(profileLogReducer, initialLogState);
  // Answers for a person the sheet no longer shows are dropped.
  const current = useRef(userId);
  current.current = userId;

  const loadProfile = useCallback(async () => {
    if (!userId) return;
    setProfile({ status: 'loading' });
    try {
      const body = await fetchUserProfile(userId);
      if (current.current !== userId) return;
      setProfile({ status: 'ready', value: adminUserFormFromAnswer(body) });
    } catch (err) {
      if (current.current !== userId) return;
      setProfile({ status: 'error', message: failed(err, "Couldn't load this person.") });
    }
  }, [userId]);

  // A new person: start over, and load their profile.
  useEffect(() => {
    setProfile({ status: 'idle' });
    setMissions({ status: 'idle' });
    setLicenses({ status: 'idle' });
    setCalls(initialCalls);
    dispatchLog({ type: 'reset' });
    if (userId) void loadProfile();
  }, [userId, loadProfile]);

  const save = useCallback(
    async (edited: AdminUserForm): Promise<SaveResult> => {
      if (!userId || profile.status !== 'ready') {
        return { ok: false, message: "This person's profile hasn't loaded yet." };
      }
      const edit = adminUserEdit(profile.value, edited);
      if (edit.kind === 'invalid') return { ok: false, message: edit.message };
      if (edit.kind === 'unchanged') return { ok: true, changed: false };
      try {
        const answer = await adminApi.updateUser(userId, edit.changes);
        // The route answers the fields as saved; keep the rest of what was loaded.
        const saved = adminUserFormFromAnswer({ ...profile.value, ...answer });
        setProfile({ status: 'ready', value: { ...saved, id: profile.value.id, email: profile.value.email } });
        // The edit is in the person's log now.
        dispatchLog({ type: 'reset' });
        return { ok: true, changed: true };
      } catch (err) {
        return { ok: false, message: failed(err, "Couldn't save. Try again.") };
      }
    },
    [userId, profile],
  );

  const endSessions = useCallback(
    async (kind: SessionKindChoice) => {
      if (!userId) return;
      await endUserSessions(userId, kind);
      dispatchLog({ type: 'reset' });
    },
    [userId],
  );

  const loadMissions = useCallback(async () => {
    setMissions({ status: 'loading' });
    try {
      setMissions({ status: 'ready', value: await fetchMissionChoices() });
    } catch (err) {
      setMissions({ status: 'error', message: failed(err, "Couldn't load the missions.") });
    }
  }, []);

  const assignMission = useCallback(
    async (missionId: string) => {
      if (!userId) return;
      await assignUserToMission(userId, missionId);
      dispatchLog({ type: 'reset' });
    },
    [userId],
  );

  const loadLicenses = useCallback(async () => {
    if (!userId) return;
    setLicenses({ status: 'loading' });
    try {
      const list = await fetchUserLicenses(userId);
      if (current.current !== userId) return;
      setLicenses({ status: 'ready', value: list });
    } catch (err) {
      if (current.current !== userId) return;
      setLicenses({ status: 'error', message: failed(err, "Couldn't load the license.") });
    }
  }, [userId]);

  const callsLoading = useRef(false);
  const loadCalls = useCallback(
    async (cursor: string | null) => {
      if (!userId || callsLoading.current) return;
      callsLoading.current = true;
      setCalls((s) => ({ ...s, loading: true, error: null }));
      try {
        const page = await fetchUserCallPage(userId, cursor);
        if (current.current !== userId) return;
        setCalls((s) => ({
          calls: cursor ? [...s.calls, ...page.calls.filter((c) => !s.calls.some((o) => o.callId === c.callId))] : page.calls,
          nextCursor: page.nextCursor,
          loaded: true,
          loading: false,
          error: null,
        }));
      } catch (err) {
        if (current.current !== userId) return;
        setCalls((s) => ({ ...s, loading: false, error: failed(err, "Couldn't load the calls.") }));
      } finally {
        callsLoading.current = false;
      }
    },
    [userId],
  );

  const logLoading = useRef(false);
  const loadLog = useCallback(
    async (cursor: string | null) => {
      if (!userId || logLoading.current) return;
      const token = TokenStorage.getAuthToken();
      if (!token) {
        dispatchLog({ type: 'error', message: 'Sign in again to see the history.' });
        return;
      }
      logLoading.current = true;
      dispatchLog({ type: 'start' });
      const result = await fetchProfileLogPage(getApiUrl(), token, userId, cursor);
      logLoading.current = false;
      if (current.current !== userId) return;
      if (result.ok) dispatchLog({ type: 'page', page: result.page, first: cursor === null });
      else dispatchLog({ type: 'error', message: result.message });
    },
    [userId],
  );

  return {
    profile,
    loadProfile,
    save,
    endSessions,
    missions,
    loadMissions,
    assignMission,
    licenses,
    loadLicenses,
    calls,
    loadCalls,
    log,
    loadLog,
    viewerId: TokenStorage.getUser()?.id ?? null,
  };
}
