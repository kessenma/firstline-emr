// apps/mobile/src/components/patient-chart/messaging/hooks/useTelegramMessagesViewModel.ts
// Main composed ViewModel for Telegram messaging — PowerSync offline-first
// Reads from local SQLite, sends via API (or queues when offline)

import { useEffect, useCallback, useMemo, useState, useRef } from 'react';
import { usePowerSync, usePowerSyncQuery, useSyncConnection } from '../../../../hooks/powersync';
import { TABLES } from '../../../../db';
import { getApiUrl } from '../../../../config';
import { getStoredToken } from '../../../../utils/storage';
import { useAuth } from '../../../../contexts/AuthContext';
import { useTelegramMessageLoading } from './useTelegramMessageLoading';
import { useTelegramMessageSending } from './useTelegramMessageSending';
import { useTelegramMediaHandling } from './useTelegramMediaHandling';
import { useTelegramRealtime } from './useTelegramRealtime';
import { useTelegramTranslation } from './useTelegramTranslation';
import { telegramMessageCache } from '../utils/telegramMessageCache';
import { useDemoChatMedia } from '../../../../hooks/useDemoMedia';
import { withDemoMessages } from '../utils/demoMessages';
import { readFailure } from '../../../../utils/apiFailure';
import { queuedTranslationsBody } from '../../../../utils/queuedTranslations';
import {
  drainQueue,
  refusedQueueSummary,
  type QueueSendResult,
} from '../../../../utils/telegramQueueDrain';
import type {
  TelegramMessagesViewModel,
  UseTelegramMessagesViewModelParams,
} from '../utils/telegramTypes';

/** Safely parse a JSON text column from SQLite */
function parseJson<T>(value: any, fallback: T): T {
  if (!value) return fallback;
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

// Extended interface with offline state
export interface TelegramMessagesViewModelOffline extends TelegramMessagesViewModel {
  isOffline: boolean;
  /** Queued items still waiting to be sent (refused ones not counted). */
  queuedCount: number;
  /** Set when the server refused queued items; they wait for Discard. */
  refusedQueueMessage: string | null;
  discardRefusedQueueItems: () => Promise<void>;
  isOfflineTranslation: boolean;
  sendTranslatedMessage: (translatedText: string, originalText: string) => Promise<void>;
  translateForSend: (text: string) => Promise<string>;
  isLanguageMismatch: boolean;
}

export function useTelegramMessagesViewModel({
  telegramChatId,
  patientId: _patientId,
  enabled = true,
  languageUsed,
}: UseTelegramMessagesViewModelParams): TelegramMessagesViewModelOffline {
  const [refreshing, setRefreshing] = useState(false);
  const isDrainingRef = useRef(false);
  const { user } = useAuth();
  const currentUserName = user
    ? `${user.first_name || user.firstName || ''} ${user.last_name || user.lastName || ''}`.trim()
    : '';

  const { isConnected } = useSyncConnection();
  const { service } = usePowerSync();
  const isOffline = !isConnected;

  // ── Message loading (PowerSync-based) ──
  const {
    messages,
    setMessages,
    isLoading: isLoadingMessages,
    error: loadError,
    setError,
    loadMessages: loadMessagesInternal,
    threadInfo,
  } = useTelegramMessageLoading({
    telegramChatId,
    enabled,
    currentUserName,
  });

  // Wrapper to match the TelegramMessagesViewModel interface (returns void)
  const loadMessages = useCallback(
    async (forceRefresh?: boolean): Promise<void> => {
      await loadMessagesInternal(forceRefresh);
    },
    [loadMessagesInternal],
  );

  // ── Message sending (with offline queue) ──
  const {
    newMessage,
    setNewMessage,
    sendMessage: sendTextMessage,
    sendTranslatedMessage,
    translateForSend,
    isSending: isSendingText,
    sendError,
    isLanguageMismatch,
  } = useTelegramMessageSending({
    telegramChatId,
    currentUserName,
    languageUsed,
    onMessageSent: (message) => {
      // Add sent message to local state immediately
      setMessages(prev => [...prev, message]);
      // PowerSync will sync the updated thread data automatically
    },
    onMessageQueued: (message) => {
      // Add queued message to local state with visual indicator
      setMessages(prev => [...prev, { ...message, _id: `queued-${Date.now()}` }]);
    },
  });

  // ── Media handling (with offline queue) ──
  const {
    sendImage: sendImageMedia,
    sendAudio: sendAudioMedia,
    isUploading,
    uploadError,
  } = useTelegramMediaHandling({
    telegramChatId,
    currentUserName,
    onMediaSent: (message) => {
      setMessages(prev => [...prev, message]);
    },
    onMediaQueued: (message) => {
      setMessages(prev => [...prev, message]);
    },
  });

  // ── Translation ──
  const {
    translateMessages,
    isTranslating,
    toggleTranslation,
    translationError,
    isOfflineTranslation,
  } = useTelegramTranslation({
    telegramChatId,
    messages,
    setMessages,
    service,
    isConnected,
  });

  // ── Real-time (simplified — PowerSync handles sync) ──
  const { isConnected: realtimeConnected } = useTelegramRealtime({
    chatId: telegramChatId,
    enabled: enabled && !!telegramChatId,
    onUpdate: useCallback(() => {
      loadMessages(true);
    }, [loadMessages]),
  });

  // ── Queued messages count ──
  const queueQuery = usePowerSyncQuery<any>(
    `SELECT * FROM ${TABLES.OFFLINE_QUEUE}
     WHERE table_name = 'telegram_threads'
       AND record_id = ?
       AND operation IN ('send_telegram_message', 'send_telegram_image', 'send_telegram_audio', 'update_telegram_translations')
     ORDER BY created_at ASC`,
    [telegramChatId || ''],
    { enabled: !!telegramChatId, refetchInterval: 3000 },
  );

  // Items the server refused stay in the queue (marked with its sentence) until discarded.
  const queueRows: any[] = queueQuery.data ?? [];
  const queuedCount = queueRows.filter(row => !row.error).length;
  const refusedQueueMessage = refusedQueueSummary(queueRows);

  const discardRefusedQueueItems = useCallback(async () => {
    const ids = queueRows.filter(row => row.error).map(row => row.id as string);
    if (ids.length === 0) return;
    await service.execute(
      `DELETE FROM ${TABLES.OFFLINE_QUEUE} WHERE id IN (${ids.map(() => '?').join(', ')})`,
      ids,
    );
    await queueQuery.refetch();
  }, [queueRows, service, queueQuery]);

  // ── Drain queue when coming back online ──
  useEffect(() => {
    if (!isConnected || isDrainingRef.current) return;
    if (queuedCount === 0) return;

    const drain = async () => {
      isDrainingRef.current = true;
      try {
        const token = await getStoredToken();
        if (!token) return;

        const post = (path: string, init: RequestInit) =>
          fetch(getApiUrl(path), {
            ...init,
            headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` },
          });
        const failed = async (res: Response, what: string): Promise<QueueSendResult> => ({
          ok: false,
          status: res.status,
          message: await readFailure(res, what),
        });
        // Upload the file, then send it into the chat (photos and voice notes).
        const sendMedia = async (
          chatPath: string,
          kind: 'photo' | 'audio',
          data: Record<string, any>,
          form: FormData,
        ): Promise<QueueSendResult> => {
          const uploadRes = await post(`${chatPath}/upload-${kind}`, { method: 'POST', body: form });
          if (!uploadRes.ok) return failed(uploadRes, `Failed to upload the ${kind}`);
          const uploadData = await uploadRes.json();
          const sendRes = await post(`${chatPath}/send-${kind}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              mediaUrl: uploadData.signedUrl,
              caption: data.caption || (kind === 'audio' ? 'Audio message' : ''),
            }),
          });
          return sendRes.ok ? { ok: true } : failed(sendRes, `Failed to send the ${kind}`);
        };

        const send = async (item: any): Promise<QueueSendResult> => {
          const data = parseJson<Record<string, any>>(item.data, {});
          const chatPath = `/telegram-thread/${encodeURIComponent(item.record_id)}`;

          if (item.operation === 'send_telegram_message') {
            const res = await post(`${chatPath}/send-text`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                text: data.text || data.message,
                ...(data.originalMessage && { originalMessage: data.originalMessage }),
              }),
            });
            return res.ok ? { ok: true } : failed(res, 'Failed to send the message');
          }
          if (item.operation === 'send_telegram_image') {
            // Re-upload queued images from their local file.
            const form = new FormData();
            form.append('file', {
              uri: data.localUri,
              type: 'image/jpeg',
              name: `photo_${Date.now()}.jpg`,
            } as any);
            form.append('telegramChatId', item.record_id);
            return sendMedia(chatPath, 'photo', data, form);
          }
          if (item.operation === 'send_telegram_audio') {
            const form = new FormData();
            form.append('file', {
              uri: data.localUri,
              type: 'audio/mp4',
              name: `audio_${Date.now()}.m4a`,
            } as any);
            form.append('telegramChatId', item.record_id);
            form.append('duration', String(data.duration || 0));
            return sendMedia(chatPath, 'audio', data, form);
          }
          if (item.operation === 'update_telegram_translations') {
            // A row queued by an earlier build may name its messages another way: it is
            // sent in the shape the route reads (utils/queuedTranslations.ts).
            const body = queuedTranslationsBody(data);
            if (!body) {
              // Nothing in it can be saved, and no retry would change that: drop it.
              console.warn('[Translation] Dropped a queued item with no translation that can be saved');
              return { ok: true };
            }
            const res = await post(`${chatPath}/update-translations`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(body),
            });
            return res.ok ? { ok: true } : failed(res, 'Failed to save the translations');
          }
          return { ok: false, status: 400, message: `Unknown queued item (${item.operation})` };
        };

        await drainQueue(queueRows, {
          send,
          remove: async id => {
            await service.execute(`DELETE FROM ${TABLES.OFFLINE_QUEUE} WHERE id = ?`, [id]);
          },
          markRefused: async (id, message) => {
            await service.execute(
              `UPDATE ${TABLES.OFFLINE_QUEUE} SET error = ?, attempted_at = ? WHERE id = ?`,
              [message, new Date().toISOString(), id],
            );
          },
          countRetry: async id => {
            await service
              .execute(
                `UPDATE ${TABLES.OFFLINE_QUEUE} SET retry_count = retry_count + 1, attempted_at = ? WHERE id = ?`,
                [new Date().toISOString(), id],
              )
              .catch(() => {});
          },
        });

        // Refresh queries
        await queueQuery.refetch();
      } finally {
        isDrainingRef.current = false;
      }
    };

    void drain();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isConnected, queuedCount]);

  // Combined states
  const isSending = isSendingText || isUploading;
  const error = loadError || sendError || uploadError || translationError;

  // Wrappers
  const sendMessage = useCallback(async () => {
    await sendTextMessage();
  }, [sendTextMessage]);

  const sendImage = useCallback(
    async (uri: string) => {
      await sendImageMedia(uri);
    },
    [sendImageMedia],
  );

  const sendAudio = useCallback(
    async (uri: string, duration: number) => {
      await sendAudioMedia(uri, duration);
    },
    [sendAudioMedia],
  );

  const retry = useCallback(() => {
    setError(null);
    loadMessages(true);
  }, [loadMessages, setError]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    telegramMessageCache.invalidateMessages(telegramChatId);
    await loadMessages(true);
    setRefreshing(false);
  }, [telegramChatId, loadMessages]);

  // Demo server only: photos and voice notes the visitor tried in this chat. They are
  // added for the screen here and nowhere else: not into `messages` (which translation
  // and the media download work on), not into the local database, not into the queue.
  // Empty on every other server, and then `shownMessages` is `messages` itself.
  const demoItems = useDemoChatMedia(telegramChatId);
  const shownMessages = useMemo(
    () => withDemoMessages(messages, demoItems, currentUserName),
    [messages, demoItems, currentUserName],
  );

  return {
    // Messages
    messages: shownMessages,
    isLoadingMessages: isLoadingMessages || refreshing,
    loadMessages,

    // Sending
    newMessage,
    setNewMessage,
    sendMessage,
    sendTranslatedMessage,
    translateForSend,
    isLanguageMismatch,
    sendImage,
    sendAudio,
    isSending,

    // Error Handling
    error,
    retry,

    // Translation
    translateMessages,
    isTranslating,
    toggleTranslation,
    isOfflineTranslation,

    // Real-time
    isConnected: realtimeConnected,

    // Thread Info
    threadInfo,

    // Refresh
    refresh,

    // Offline state
    isOffline,
    queuedCount,
    refusedQueueMessage,
    discardRefusedQueueItems,
  };
}

export default useTelegramMessagesViewModel;
