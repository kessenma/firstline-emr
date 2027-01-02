// apps/mobile/src/viewModels/admin/useMissionsManagementViewModel.ts
// ViewModel for admin missions management
// HYBRID APPROACH: Reads from PowerSync (offline-first), writes via API (reliable)

import { useState, useCallback, useMemo } from 'react';
import { plural } from '@firstline/shared/i18n';
import { useMissions, type MissionOption, type MissionUrl, type MissionHospital, type MissionHospitalImage } from '../../hooks/useMissions';
import { usePowerSyncQuery } from '../../hooks/powersync';
import { useMissionMembers } from '../../hooks/useMissionMembers';
import { memberCounts } from '../../utils/missionMembership';
import { TABLES } from '../../db/powerSyncSchema';
import { TokenStorage } from '../../services/TokenStorage';
import { getApiUrl, getBaseUrl } from '../../config';
import { assertUploadAllowed } from '../../services/demoUploads';
import { serverAnswerError } from '../../utils/logSafe';
import { readFailure } from '../../utils/apiFailure';
import { useAuth } from '../../contexts/AuthContext';
import {
  dateChangeLines,
  uploadStagedFiles,
  type StagedFile,
  type StagedUploadResult,
} from '../../utils/admin/missionForm';

// ─── Types ────────────────────────────────────────────────────────────────────

export type { MissionOption, MissionUrl, MissionHospital, MissionHospitalImage };

export interface MissionWithCount extends MissionOption {
  memberCount: number;
  groupChatThreadId: string | null;
}

export interface MissionMember {
  id: string;
  firstName: string | null;
  lastName: string | null;
  email: string;
  accountType: string | null;
}

export interface MissionAttachment {
  id: string;
  missionId: string;
  displayName: string | null;
  fileName: string | null;
  contentType: string;
  fileSize: number | null;
  createdAt: string | null;
}

interface MissionFormData {
  name: string;
  country: string;
  city?: string;
  hospitals?: MissionHospital[];
  description?: string;
  status?: string;
  startDate?: string;
  endDate?: string;
  urls?: MissionUrl[];
  defaultIntakeHospital?: string | null;
}

// PowerSync row types
interface UserRow {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email: string;
  account_type: string | null;
}

interface MissionRow {
  id: string;
  group_chat_thread_id: string | null;
}

interface AttachmentRow {
  id: string;
  mission_id: string;
  display_name: string | null;
  file_name: string | null;
  content_type: string;
  file_size: number | null;
  created_at: string | null;
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function useMissionsManagementViewModel() {
  const { missions, loading: missionsLoading } = useMissions();

  // Query all users (admins have global bucket) for member counting + search
  const usersQuery = usePowerSyncQuery<UserRow>(
    `SELECT id, first_name, last_name, email, account_type FROM ${TABLES.USERS}`,
    [],
  );
  // Membership from the synced team_members rows (PRG9: not the old users.missions copy).
  const { byUser: membership } = useMissionMembers();
  const counts = useMemo(() => memberCounts(membership), [membership]);
  const usersQueryData = usersQuery.data;
  const allUsers = useMemo(() => usersQueryData || [], [usersQueryData]);

  // Query all mission rows for group_chat_thread_id
  const missionExtraQuery = usePowerSyncQuery<MissionRow>(
    `SELECT id, group_chat_thread_id FROM ${TABLES.MISSIONS}`,
    [],
  );
  const missionExtras = missionExtraQuery.data || [];

  // The chats this admin is in: Messages lists only those, so "Open Group Chat" opens the
  // mission's chat there only when it is one of them.
  const { user } = useAuth();
  const myThreadsQuery = usePowerSyncQuery<{ thread_id: string }>(
    `SELECT thread_id FROM ${TABLES.INTERNAL_MESSAGE_THREAD_PARTICIPANTS} WHERE user_id = ? AND left_at IS NULL`,
    user?.id ? [user.id] : [],
    { enabled: !!user?.id },
  );
  const myThreadsData = myThreadsQuery.data;
  const myThreadIds = useMemo(
    () => new Set((myThreadsData ?? []).map((r) => r.thread_id)),
    [myThreadsData],
  );

  // Compute missions with member counts (offline)
  const missionsData: MissionWithCount[] = missions.map((m) => {
    const memberCount = counts.get(m.id) ?? 0;
    const extra = missionExtras.find((e) => e.id === m.id);
    return {
      ...m,
      memberCount,
      groupChatThreadId: extra?.group_chat_thread_id ?? null,
    };
  });

  // ─── State ────────────────────────────────────────────────────────────────

  const [isMutating, setIsMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Members — derived reactively from allUsers; hidden ids cover optimistic removes
  const [selectedMissionId, setSelectedMissionId] = useState<string | null>(null);
  const [hiddenMemberIds, setHiddenMemberIds] = useState<string[]>([]);

  // Full user roster for the add-members list (admins sync all users offline)
  const allUsersDirectory: MissionMember[] = useMemo(
    () =>
      allUsers.map((u) => ({
        id: u.id,
        firstName: u.first_name,
        lastName: u.last_name,
        email: u.email,
        accountType: u.account_type,
      })),
    [allUsers],
  );

  // Attachments — reactive query keyed by the mission being viewed/edited;
  // hidden ids cover optimistic deletes until PowerSync syncs
  const [attachmentsMissionId, setAttachmentsMissionId] = useState<string | null>(null);
  const [hiddenAttachmentIds, setHiddenAttachmentIds] = useState<string[]>([]);

  const attachmentsQuery = usePowerSyncQuery<AttachmentRow>(
    `SELECT id, mission_id, display_name, file_name, content_type, file_size, created_at FROM ${TABLES.MISSION_ATTACHMENTS} WHERE mission_id = ?`,
    attachmentsMissionId ? [attachmentsMissionId] : [],
    { enabled: attachmentsMissionId !== null },
  );

  const selectedAttachments: MissionAttachment[] = useMemo(() => {
    const rows = attachmentsQuery.data || [];
    return rows
      .filter((row) => !hiddenAttachmentIds.includes(row.id))
      .map((row) => ({
        id: row.id,
        missionId: row.mission_id,
        displayName: row.display_name,
        fileName: row.file_name,
        contentType: row.content_type,
        fileSize: row.file_size,
        createdAt: row.created_at,
      }));
  }, [attachmentsQuery.data, hiddenAttachmentIds]);

  // ─── Helpers ──────────────────────────────────────────────────────────────

  const getAuthHeaders = useCallback((): Record<string, string> => {
    const token = TokenStorage.getAuthToken();
    if (!token) throw new Error('No authentication token found');
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };
  }, []);

  const apiRequest = useCallback(
    async <T = unknown>(endpoint: string, body?: unknown): Promise<T> => {
      const url = getApiUrl(endpoint);
      const res = await fetch(url, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: body ? JSON.stringify(body) : undefined,
      });
      if (!res.ok) {
        // The route's own sentence ("Name and country are required"), never the raw body.
        throw serverAnswerError(await readFailure(res, 'Request failed'), res.status);
      }
      return res.json();
    },
    [getAuthHeaders],
  );

  // ─── Offline member lookup (reactive — recomputes when allUsers syncs) ────

  const selectedMissionMembers: MissionMember[] = useMemo(() => {
    if (!selectedMissionId) return [];
    const members: MissionMember[] = [];
    for (const user of allUsers) {
      if (hiddenMemberIds.includes(user.id)) continue;
      if (!(membership.get(user.id) ?? []).includes(selectedMissionId)) continue;
      members.push({
        id: user.id,
        firstName: user.first_name,
        lastName: user.last_name,
        email: user.email,
        accountType: user.account_type,
      });
    }
    return members;
  }, [allUsers, selectedMissionId, hiddenMemberIds, membership]);

  const fetchMissionMembers = useCallback(
    (missionId: string) => {
      setHiddenMemberIds([]);
      setSelectedMissionId(missionId);
    },
    [],
  );

  // ─── Attachment reads (offline, reactive) ─────────────────────────────────

  // Thin wrapper — points the reactive attachments query at a mission
  const fetchMissionAttachments = useCallback(
    (missionId: string) => {
      setHiddenAttachmentIds([]);
      setAttachmentsMissionId(missionId);
    },
    [],
  );

  // ─── API Mutations ────────────────────────────────────────────────────────

  // One attachment upload; throws the route's sentence when it refuses.
  const postAttachment = useCallback(
    async (missionId: string, fileUri: string, fileName: string, fileType: string, displayName: string) => {
      const token = TokenStorage.getAuthToken();
      if (!token) throw new Error('No authentication token');
      assertUploadAllowed();

      const formData = new FormData();
      formData.append('file', {
        uri: fileUri,
        name: fileName,
        type: fileType,
      } as unknown as Blob);
      formData.append('displayName', displayName);

      const url = `${getBaseUrl()}/api/missions/${missionId}/upload-attachment`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });

      if (!res.ok) {
        throw serverAnswerError(await readFailure(res, 'Upload failed'), res.status);
      }
    },
    [],
  );

  const handleCreateMission = useCallback(
    async (
      data: MissionFormData,
      files: readonly StagedFile[] = [],
    ): Promise<{ missionId: string | null; uploads: StagedUploadResult | null }> => {
      setIsMutating(true);
      setError(null);
      try {
        const created = await apiRequest<{ mission?: { id?: string } }>('/admin/POST/create-mission', data);
        // PowerSync will auto-sync the new mission
        const missionId = created?.mission?.id ?? null;
        // Files picked in the form go up once the mission exists (as the web does).
        const uploads =
          missionId && files.length > 0
            ? await uploadStagedFiles(files, (f) => postAttachment(missionId, f.uri, f.name, f.type, f.name))
            : null;
        return { missionId, uploads };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to create mission';
        setError(msg);
        throw err;
      } finally {
        setIsMutating(false);
      }
    },
    [apiRequest, postAttachment],
  );

  const handleUpdateMission = useCallback(
    async (missionId: string, data: MissionFormData) => {
      setIsMutating(true);
      setError(null);
      try {
        await apiRequest('/admin/POST/update-mission', { missionId, ...data });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to update mission';
        setError(msg);
        throw err;
      } finally {
        setIsMutating(false);
      }
    },
    [apiRequest],
  );

  const handleDeleteMission = useCallback(
    async (missionId: string, archiveChat: boolean) => {
      setIsMutating(true);
      setError(null);
      try {
        await apiRequest('/admin/POST/delete-mission', { missionId, archiveChat });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to delete mission';
        setError(msg);
        throw err;
      } finally {
        setIsMutating(false);
      }
    },
    [apiRequest],
  );

  const handleSetActiveIntake = useCallback(
    async (missionId: string | null) => {
      setIsMutating(true);
      setError(null);
      try {
        await apiRequest('/admin/POST/set-active-intake-mission', { missionId });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to set active intake';
        setError(msg);
        throw err;
      } finally {
        setIsMutating(false);
      }
    },
    [apiRequest],
  );

  const handleAssignMembers = useCallback(
    async (missionId: string, userIds: string[]) => {
      setIsMutating(true);
      setError(null);
      try {
        await apiRequest('/admin/POST/assign-mission-members', {
          missionId,
          userIds,
          action: 'add',
        });
        // Reactive users query picks up the new memberships when they sync
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to assign members';
        setError(msg);
        throw err;
      } finally {
        setIsMutating(false);
      }
    },
    [apiRequest],
  );

  const handleRemoveMember = useCallback(
    async (missionId: string, userId: string) => {
      setIsMutating(true);
      setError(null);
      try {
        await apiRequest('/admin/POST/assign-mission-members', {
          missionId,
          userIds: [userId],
          action: 'remove',
        });
        // Optimistic update — hide until PowerSync syncs the removal
        setHiddenMemberIds((prev) => [...prev, userId]);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to remove member';
        setError(msg);
        throw err;
      } finally {
        setIsMutating(false);
      }
    },
    [apiRequest],
  );

  const handleUploadAttachment = useCallback(
    async (missionId: string, fileUri: string, fileName: string, fileType: string, displayName: string) => {
      setIsMutating(true);
      setError(null);
      try {
        await postAttachment(missionId, fileUri, fileName, fileType, displayName);
        // Reactive attachments query picks up the new row when it syncs
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to upload attachment';
        setError(msg);
        throw err;
      } finally {
        setIsMutating(false);
      }
    },
    [postAttachment],
  );

  const handleDeleteAttachment = useCallback(
    async (missionId: string, attachmentId: string) => {
      setIsMutating(true);
      setError(null);
      try {
        const token = TokenStorage.getAuthToken();
        if (!token) throw new Error('No authentication token');

        const url = `${getBaseUrl()}/api/missions/${missionId}/delete-attachment`;
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ attachmentId }),
        });

        if (!res.ok) {
          throw serverAnswerError(await readFailure(res, 'Delete failed'), res.status);
        }

        // Optimistic update — hide until PowerSync syncs the delete
        setHiddenAttachmentIds((prev) => [...prev, attachmentId]);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to delete attachment';
        setError(msg);
        throw err;
      } finally {
        setIsMutating(false);
      }
    },
    [],
  );

  const handleUploadHospitalImage = useCallback(
    async (missionId: string, hospitalName: string, fileUri: string, fileName: string, fileType: string): Promise<MissionHospitalImage | null> => {
      try {
        const token = TokenStorage.getAuthToken();
        if (!token) throw new Error('No authentication token');
        assertUploadAllowed();

        const formData = new FormData();
        formData.append('file', {
          uri: fileUri,
          name: fileName,
          type: fileType,
        } as unknown as Blob);
        formData.append('hospitalName', hospitalName);

        const url = `${getBaseUrl()}/api/missions/${missionId}/upload-hospital-image`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: formData,
        });

        if (!res.ok) {
          throw serverAnswerError(await readFailure(res, 'Upload failed'), res.status);
        }

        const data = await res.json();
        return data.image as MissionHospitalImage;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to upload hospital image';
        setError(msg);
        return null;
      }
    },
    [],
  );

  const handleDeleteHospitalImage = useCallback(
    async (missionId: string, filePath: string): Promise<boolean> => {
      try {
        const token = TokenStorage.getAuthToken();
        if (!token) throw new Error('No authentication token');

        const url = `${getBaseUrl()}/api/missions/${missionId}/delete-hospital-image`;
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ filePath }),
        });

        if (!res.ok) {
          throw serverAnswerError(await readFailure(res, 'Delete failed'), res.status);
        }

        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to delete hospital image';
        setError(msg);
        return false;
      }
    },
    [],
  );

  const computeChangeSummary = useCallback(
    (original: MissionOption, updatedData: MissionFormData): string[] => {
      const changes: string[] = [];
      if (updatedData.name && updatedData.name !== original.name) changes.push(`Rename to "${updatedData.name}"`);
      if (updatedData.description !== undefined && (updatedData.description || '') !== (original.description || '')) changes.push('Update description');
      if (updatedData.country && updatedData.country !== original.country) changes.push(`Change country to ${updatedData.country}`);
      if (updatedData.city !== undefined && (updatedData.city || '') !== (original.city || '')) changes.push(updatedData.city ? `Change city to ${updatedData.city}` : 'Remove city');
      if (updatedData.status && updatedData.status !== original.status) changes.push(`Change status to ${updatedData.status}`);
      // Dates too: without them, a change of dates alone saved nothing.
      changes.push(...dateChangeLines(original, updatedData));

      if (updatedData.hospitals) {
        const oldNames = new Set(original.hospitals.map((h) => h.name));
        const newNames = new Set(updatedData.hospitals.map((h) => h.name));
        const added = updatedData.hospitals.filter((h) => !oldNames.has(h.name));
        const removed = original.hospitals.filter((h) => !newNames.has(h.name));
        if (added.length > 0) changes.push(plural(added.length, { one: 'Add hospital: {names}', other: 'Add hospitals: {names}' }, { names: added.map((h) => h.name).join(', ') }));
        if (removed.length > 0) changes.push(plural(removed.length, { one: 'Remove hospital: {names}', other: 'Remove hospitals: {names}' }, { names: removed.map((h) => h.name).join(', ') }));
      }

      return changes;
    },
    [],
  );

  return {
    // Data
    missionsData,
    isLoading: missionsLoading,
    isMutating,
    error,

    // Members
    selectedMissionId,
    selectedMissionMembers,
    fetchMissionMembers,

    // Full roster for add-members list (filtered client-side in the view)
    allUsersDirectory,

    // The chats this admin is in (for the mission's group chat)
    myThreadIds,

    // Attachments
    selectedAttachments,
    fetchMissionAttachments,

    // Mutations
    handleCreateMission,
    handleUpdateMission,
    handleDeleteMission,
    handleSetActiveIntake,
    handleAssignMembers,
    handleRemoveMember,
    handleUploadAttachment,
    handleDeleteAttachment,
    handleUploadHospitalImage,
    handleDeleteHospitalImage,
    computeChangeSummary,
  };
}
