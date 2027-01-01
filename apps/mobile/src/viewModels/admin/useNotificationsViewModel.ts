// apps/mobile/src/viewModels/admin/useNotificationsViewModel.ts
// ViewModel for admin notifications functionality
// HYBRID APPROACH: Reads history from PowerSync via reactive watch (offline-first), sends via API (reliable)

import { useState, useCallback, useMemo } from 'react';
import { usePowerSync, usePowerSyncQuery } from '../../hooks/powersync';
import { TokenStorage } from '../../services/TokenStorage';
import { getBaseUrl } from '../../config';
import { assertUploadAllowed } from '../../services/demoUploads';
import { errorForLog, serverAnswerError } from '../../utils/logSafe';
import { readFailure } from '../../utils/apiFailure';
import { linksToSend, noticeImageProblem } from '../../utils/admin/notificationsAdmin';

interface AdminNotificationLink {
  url: string;
  displayName: string;
}

interface AdminNotificationImage {
  filePath: string;
  fileName: string;
  fileSize: number;
  contentType: string;
}

// A sent notice as an admin's phone holds it. Who it went to is not here: the server keeps that
// in notification_recipients, which isn't synced to phones.
interface AdminNotification {
  id: string;
  message: string;
  type: 'announcement' | 'alert' | 'reminder';
  senderId: string;
  senderName?: string;
  actionUrl?: string;
  description?: string;
  links?: AdminNotificationLink[];
  images?: AdminNotificationImage[];
  createdAt: string;
}

interface UseNotificationsViewModelReturn {
  // Form state
  message: string;
  setMessage: (message: string) => void;
  type: 'announcement' | 'alert' | 'reminder';
  setType: (type: 'announcement' | 'alert' | 'reminder') => void;
  notifyDoctors: boolean;
  setNotifyDoctors: (notify: boolean) => void;
  notifyTriage: boolean;
  setNotifyTriage: (notify: boolean) => void;
  actionUrl: string;
  setActionUrl: (url: string) => void;
  description: string;
  setDescription: (desc: string) => void;
  links: AdminNotificationLink[];
  addLink: () => void;
  updateLink: (index: number, field: 'url' | 'displayName', value: string) => void;
  removeLink: (index: number) => void;
  images: AdminNotificationImage[];
  /** Upload one picked picture (PNG, JPG or WebP, up to 10 MB). Never throws. */
  uploadImage: (file: { uri: string; name: string; type: string; size?: number }) => Promise<void>;
  removeImage: (index: number) => void;
  isUploadingImage: boolean;

  // Notification history
  notifications: AdminNotification[];

  // Loading states
  isSending: boolean;
  isLoadingHistory: boolean;
  isRefreshing: boolean;

  // Error state: the send form's (send or upload refused) or the history's, send first
  error: Error | null;
  sendError: Error | null;
  historyError: Error | null;

  // Actions
  sendNotification: () => Promise<void>;
  fetchNotificationHistory: () => Promise<void>;
  refreshHistory: () => Promise<void>;
  clearForm: () => void;

  // Validation
  canSend: boolean;
}

// Database row type from PowerSync: the columns the sync rules send an admin (global bucket),
// plus the sender's name from the synced users rows.
interface DbAdminNotification {
  id: string;
  message: string;
  type: string;
  sender_id: string;
  action_url: string | null;
  description: string | null;
  links: string | null;
  images: string | null;
  created_at: string;
  sender_first_name: string | null;
  sender_last_name: string | null;
}

const HISTORY_SQL = `
  SELECT n.id, n.message, n.type, n.sender_id, n.action_url, n.description, n.links, n.images,
         n.created_at, u.first_name AS sender_first_name, u.last_name AS sender_last_name
  FROM admin_notifications n
  LEFT JOIN users u ON u.id = n.sender_id
  ORDER BY n.created_at DESC
  LIMIT 50
`;

const NOT_READY_ERROR = new Error('Offline sync not available.');

// JSON columns arrive as text from PowerSync; a single malformed value must not
// blank the whole list
function safeParseArray<T>(value: string | null): T[] | undefined {
  if (!value) return undefined;
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? (parsed as T[]) : undefined;
  } catch {
    return undefined;
  }
}

function mapRowToAdminNotification(row: DbAdminNotification): AdminNotification {
  return {
    id: row.id,
    message: row.message,
    type: row.type as 'announcement' | 'alert' | 'reminder',
    senderId: row.sender_id,
    senderName:
      [row.sender_first_name, row.sender_last_name].filter(Boolean).join(' ').trim() || undefined,
    actionUrl: row.action_url ?? undefined,
    description: row.description ?? undefined,
    links: safeParseArray<AdminNotificationLink>(row.links),
    images: safeParseArray<AdminNotificationImage>(row.images),
    createdAt: row.created_at,
  };
}

export function useNotificationsViewModel(): UseNotificationsViewModelReturn {
  // Form state
  const [message, setMessage] = useState('');
  const [type, setType] = useState<'announcement' | 'alert' | 'reminder'>('announcement');
  const [notifyDoctors, setNotifyDoctors] = useState(false);
  const [notifyTriage, setNotifyTriage] = useState(false);
  const [actionUrl, setActionUrl] = useState('');
  const [description, setDescription] = useState('');
  const [links, setLinks] = useState<AdminNotificationLink[]>([]);
  const [images, setImages] = useState<AdminNotificationImage[]>([]);
  const [isUploadingImage, setIsUploadingImage] = useState(false);

  // Mutation states
  const [isSending, setIsSending] = useState(false);
  const [mutationError, setMutationError] = useState<Error | null>(null);

  // Notification history — reactive watch on PowerSync. New rows (including
  // notifications sent from this device once they sync back) appear
  // automatically without manual refetching.
  const { isInitialized } = usePowerSync();
  const historyQuery = usePowerSyncQuery<DbAdminNotification>(HISTORY_SQL, [], {
    enabled: isInitialized,
  });

  const notifications = useMemo(
    () => (historyQuery.data ?? []).map(mapRowToAdminNotification),
    [historyQuery.data],
  );

  const isLoadingHistory =
    isInitialized && historyQuery.loading && historyQuery.data === undefined;
  const isRefreshing = historyQuery.isRefetching;
  const historyError = !isInitialized ? NOT_READY_ERROR : historyQuery.error;
  const error = mutationError ?? historyError;

  // Restarting the watch doubles as manual fetch/refresh for pull-to-refresh
  const { refetch: refetchHistory } = historyQuery;

  // Get API auth headers for sending notifications
  const getAuthHeaders = useCallback(() => {
    const token = TokenStorage.getAuthToken();

    if (!token) {
      throw new Error('No authentication token found');
    }

    return {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
    };
  }, []);

  // Get current user ID
  const getUserId = useCallback(() => {
    const user = TokenStorage.getUser();
    return user?.id;
  }, []);

  // Validation
  const canSend = message.trim().length > 0 && (notifyDoctors || notifyTriage);

  // Clear form
  const clearForm = useCallback(() => {
    setMessage('');
    setType('announcement');
    setNotifyDoctors(false);
    setNotifyTriage(false);
    setActionUrl('');
    setDescription('');
    setLinks([]);
    setImages([]);
    setMutationError(null);
  }, []);

  // Send notification via API (must go through server for push notifications).
  // The reactive watch picks up the new row once it syncs back — no manual
  // refetch needed.
  const sendNotification = useCallback(async () => {
    if (!canSend) {
      setMutationError(new Error('Please enter a message and select at least one recipient type'));
      return;
    }

    try {
      setIsSending(true);
      setMutationError(null);

      const headers = getAuthHeaders();
      const baseUrl = getBaseUrl();
      const senderId = getUserId();

      console.log('[Notifications] Sending notification via API...');

      const response = await fetch(`${baseUrl}/api/notifications/admin`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          message: message.trim(),
          type,
          notifyDoctors,
          notifyTriage,
          senderId,
          actionUrl: actionUrl.trim() || null,
          description: description.trim() || null,
          // Rows without an address are left out; a link without a name shows its address.
          links: linksToSend(links),
          images: images.length > 0 ? images : null,
        }),
      });

      if (!response.ok) {
        // The route's own sentence (for example "No users found for the selected roles."),
        // not only the status.
        throw serverAnswerError(await readFailure(response, 'Failed to send notification'), response.status);
      }

      console.log('[Notifications] Notification sent successfully');

      // Clear form on success
      clearForm();
    } catch (err) {
      const errorObj = err instanceof Error ? err : new Error('Failed to send notification');
      setMutationError(errorObj);
      console.error('[Notifications] Error sending notification:', errorForLog(err));
      throw errorObj;
    } finally {
      setIsSending(false);
    }
  }, [
    canSend,
    message,
    type,
    notifyDoctors,
    notifyTriage,
    actionUrl,
    description,
    links,
    images,
    getAuthHeaders,
    getUserId,
    clearForm,
  ]);

  // Image upload
  const uploadImage = useCallback(async (file: { uri: string; name: string; type: string; size?: number }) => {
    // The route refuses other types and larger files; say so before sending the picture.
    const problem = noticeImageProblem(file.type, file.size);
    if (problem) {
      setMutationError(new Error(problem));
      return;
    }
    setIsUploadingImage(true);
    setMutationError(null);
    try {
      assertUploadAllowed();
      const headers = getAuthHeaders();
      const baseUrl = getBaseUrl();

      const formData = new FormData();
      formData.append('file', {
        uri: file.uri,
        name: file.name,
        type: file.type,
      } as any);

      const response = await fetch(`${baseUrl}/api/notifications/admin/upload-image`, {
        method: 'POST',
        headers: {
          'Authorization': headers.Authorization,
        },
        body: formData,
      });

      if (!response.ok) {
        // A proxy's HTML page (413, 502) is not JSON: never let the parse error replace it.
        throw serverAnswerError(await readFailure(response, 'Failed to upload image'), response.status);
      }

      const result = await response.json();
      setImages(prev => [...prev, result]);
    } catch (err) {
      const errorObj = err instanceof Error ? err : new Error('Failed to upload image');
      setMutationError(errorObj);
      console.error('[Notifications] Image upload error:', errorForLog(err));
    } finally {
      setIsUploadingImage(false);
    }
  }, [getAuthHeaders]);

  const removeImage = useCallback((index: number) => {
    setImages(prev => prev.filter((_, i) => i !== index));
  }, []);

  const addLink = useCallback(() => {
    setLinks(prev => [...prev, { url: '', displayName: '' }]);
  }, []);

  const updateLink = useCallback((index: number, field: 'url' | 'displayName', value: string) => {
    setLinks(prev => prev.map((link, i) => i === index ? { ...link, [field]: value } : link));
  }, []);

  const removeLink = useCallback((index: number) => {
    setLinks(prev => prev.filter((_, i) => i !== index));
  }, []);

  return {
    message,
    setMessage,
    type,
    setType,
    notifyDoctors,
    setNotifyDoctors,
    notifyTriage,
    setNotifyTriage,
    actionUrl,
    setActionUrl,
    description,
    setDescription,
    links,
    addLink,
    updateLink,
    removeLink,
    images,
    uploadImage,
    removeImage,
    isUploadingImage,
    notifications,
    isSending,
    isLoadingHistory,
    isRefreshing,
    error,
    sendError: mutationError,
    historyError,
    sendNotification,
    fetchNotificationHistory: refetchHistory,
    refreshHistory: refetchHistory,
    clearForm,
    canSend,
  };
}
