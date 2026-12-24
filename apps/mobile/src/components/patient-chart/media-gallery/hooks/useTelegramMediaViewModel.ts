// apps/mobile/src/components/patient-chart/media-gallery/hooks/useTelegramMediaViewModel.ts
// ViewModel for telegram media: fetches all media types, filters client-side, resolves signed URLs
// through the media route (MediaService.getSignedUrl); see utils/telegramMedia.ts.

import { useState, useEffect, useCallback, useMemo } from 'react';
import { usePatientChart } from '../../PatientChartContext';
import { usePowerSync, useSyncConnection } from '../../../../hooks/powersync';
import { getApiUrl } from '../../../../config';
import { getStoredToken } from '../../../../utils/storage';
import {
  getCachedMedia,
  downloadAndCacheMedia,
} from '../../../../services/TelegramMediaCacheService';
import { getSignedUrl } from '../../../../services/MediaService';
import { resolveTelegramMedia, unavailableMediaMessage } from '../../../../utils/telegramMedia';
import type { MediaThumbnailItem } from '../../../ui/MediaThumbnail';
import { matchesMediaFilter } from '@firstline/shared/media';
import type { MediaFilter } from '@firstline/shared/media';
import { DEMO_MEDIA_LABEL, type DemoMediaItem } from '../../../../services/demoMedia';
import { useDemoChatMedia } from '../../../../hooks/useDemoMedia';
import { errorForLog } from '../../../../utils/logSafe';

export type TelegramMediaFilter = MediaFilter;

/** A grid item; `demoLocal` marks one a demo visitor tried in the chat (never uploaded). */
export type TelegramMediaItem = MediaThumbnailItem & { fileName?: string; demoLocal?: boolean };

function demoChatItem(item: DemoMediaItem): TelegramMediaItem {
  return {
    id: item.id,
    uri: item.uri,
    type: item.type,
    fileName: item.fileName,
    caption: DEMO_MEDIA_LABEL,
    demoLocal: true,
  };
}

interface UseTelegramMediaViewModelReturn {
  mediaFilter: TelegramMediaFilter;
  setMediaFilter: (filter: TelegramMediaFilter) => void;
  items: TelegramMediaItem[];
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  selectedIndex: number | null;
  openFullScreen: (index: number) => void;
  closeFullScreen: () => void;
}

export function useTelegramMediaViewModel(
  mediaCacheEnabled: boolean,
): UseTelegramMediaViewModelReturn {
  const { patientInfo } = usePatientChart();
  const { service } = usePowerSync();
  const { isConnected } = useSyncConnection();

  const [mediaFilter, setMediaFilter] = useState<TelegramMediaFilter>('all');
  const [allItems, setAllItems] = useState<MediaThumbnailItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const telegramChatId = patientInfo?.telegramChatId;

  // Fetch ALL media types at once (no mediaType param → API returns image, video, audio, file)
  const fetchMedia = useCallback(async () => {
    if (!telegramChatId) {
      setAllItems([]);
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const token = await getStoredToken();
      if (!token) {
        setError('Not authenticated');
        return;
      }

      const listResponse = await fetch(
        getApiUrl(`/telegram-thread/list-media?chatId=${encodeURIComponent(telegramChatId)}`),
        {
          method: 'GET',
          headers: { Authorization: `Bearer ${token}` },
        },
      );

      if (!listResponse.ok) {
        if (listResponse.status === 404) {
          setAllItems([]);
          return;
        }
        throw new Error(`Failed to list media: ${listResponse.status}`);
      }

      const { media } = await listResponse.json();

      if (!media || media.length === 0) {
        setAllItems([]);
        return;
      }

      // Cached copy first (works offline), else an address from the media route.
      const { items: resolved, unavailable } = await resolveTelegramMedia(media, {
        getCachedMedia: (fileKey) => getCachedMedia(fileKey, service),
        getSignedUrl: (fileKey) => getSignedUrl(fileKey),
        isConnected,
        cacheImage: mediaCacheEnabled
          ? (fileKey) => {
              downloadAndCacheMedia(fileKey, service).catch(() => {});
            }
          : undefined,
      });

      setAllItems(resolved);
      setError(unavailableMediaMessage(unavailable));
    } catch (err) {
      console.error('[TelegramMediaVM] Error fetching media:', errorForLog(err));
      setError('Failed to load media');
    } finally {
      setIsLoading(false);
    }
  }, [telegramChatId, service, isConnected, mediaCacheEnabled]);

  useEffect(() => {
    fetchMedia();
  }, [fetchMedia]);

  // Filter items client-side based on selected filter. Demo server only: what the visitor
  // tried in this patient's chat comes first (kept on the phone; it is not in the server's
  // list and its path is never sent anywhere).
  const demoItems = useDemoChatMedia(telegramChatId);
  const items = useMemo((): TelegramMediaItem[] => {
    const stored = allItems.filter(item => matchesMediaFilter(item.type, mediaFilter));
    if (demoItems.length === 0) return stored;
    const tried = demoItems
      .map(demoChatItem)
      .reverse()
      .filter(item => matchesMediaFilter(item.type, mediaFilter));
    return [...tried, ...stored];
  }, [allItems, mediaFilter, demoItems]);

  const refresh = useCallback(async () => {
    await fetchMedia();
  }, [fetchMedia]);

  const openFullScreen = useCallback((index: number) => {
    setSelectedIndex(index);
  }, []);

  const closeFullScreen = useCallback(() => {
    setSelectedIndex(null);
  }, []);

  return {
    mediaFilter,
    setMediaFilter,
    items,
    isLoading,
    error,
    refresh,
    selectedIndex,
    openFullScreen,
    closeFullScreen,
  };
}
