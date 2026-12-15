// apps/mobile/src/components/patient-chart/media-gallery/hooks/usePatientPhotosViewModel.ts
// ViewModel for patient photos: resolves signed URLs, manages fullscreen state

import { useState, useEffect, useCallback, useMemo } from 'react';
import { usePatientChart } from '../../PatientChartContext';
import { usePowerSync, useSyncConnection } from '../../../../hooks/powersync';
import {
  getPatientPhotoSignedUrl,
  downloadAndCachePatientPhoto,
} from '../../../../services/PatientMediaService';
import { getCachedMedia } from '../../../../services/TelegramMediaCacheService';
import { DEMO_MEDIA_LABEL, type DemoMediaItem } from '../../../../services/demoMedia';
import { useDemoChartMedia } from '../../../../hooks/useDemoMedia';
import type { MediaThumbnailItem } from '../../../ui/MediaThumbnail';
import { inferMediaTypeFromUrl } from '@firstline/shared/media';

function inferMediaType(photo: { url: string; type?: string }): 'image' | 'pdf' {
  if (photo.type === 'pdf') return 'pdf';
  const inferred = inferMediaTypeFromUrl(photo.url);
  return inferred === 'pdf' ? 'pdf' : 'image';
}

interface ResolvedPhoto extends MediaThumbnailItem {
  originalUrl: string;
  /** For the viewer: names the format when the address has no extension. */
  fileName?: string;
  /** A photo a demo visitor tried: on this phone only, never uploaded. */
  demoLocal?: boolean;
}

/**
 * A demo visitor's photo as a grid item. It is already a file on this phone (or a sample
 * inside the app), so it never goes through the signed-address lookup the stored photos
 * use, and its path is never put into a request.
 */
function demoPhoto(item: DemoMediaItem): ResolvedPhoto {
  return {
    id: item.id,
    uri: item.uri,
    type: 'image',
    originalUrl: '',
    fileName: item.fileName,
    caption: DEMO_MEDIA_LABEL,
    demoLocal: true,
  };
}

interface UsePatientPhotosViewModelReturn {
  photos: ResolvedPhoto[];
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  selectedIndex: number | null;
  openFullScreen: (index: number) => void;
  closeFullScreen: () => void;
}

export function usePatientPhotosViewModel(
  mediaCacheEnabled: boolean,
): UsePatientPhotosViewModelReturn {
  const { patientInfo, photos: rawPhotos, loadingMedia } = usePatientChart();
  const { service } = usePowerSync();
  const { isConnected } = useSyncConnection();

  const [resolvedPhotos, setResolvedPhotos] = useState<ResolvedPhoto[]>([]);
  const [isResolving, setIsResolving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const patientId = patientInfo?.id || '';

  // Resolve signed URLs for all photos
  const resolvePhotos = useCallback(async () => {
    if (!rawPhotos || rawPhotos.length === 0 || !patientId) {
      setResolvedPhotos([]);
      return;
    }

    setIsResolving(true);
    setError(null);

    try {
      const resolved = await Promise.all(
        rawPhotos.map(async (photo, index) => {
          const id = photo.id || `patient-photo-${index}`;
          const filePath = photo.url;
          const mediaType = inferMediaType(photo);

          // Try cache first (works offline)
          const cached = await getCachedMedia(filePath, service);
          if (cached) {
            return {
              id,
              uri: cached,
              type: mediaType,
              originalUrl: filePath,
              caption: photo.caption,
            };
          }

          // Online: get signed URL
          if (isConnected) {
            const signedUrl = await getPatientPhotoSignedUrl(patientId, filePath);

            // Cache if consent given
            if (mediaCacheEnabled && signedUrl) {
              downloadAndCachePatientPhoto(patientId, filePath, service).catch(() => {
                // background cache, don't block UI
              });
            }

            if (signedUrl) {
              return {
                id,
                uri: signedUrl,
                type: mediaType,
                originalUrl: filePath,
                caption: photo.caption,
              };
            }
          }

          // Fallback: use raw URL (may not work without signing)
          return {
            id,
            uri: filePath,
            type: mediaType,
            originalUrl: filePath,
            caption: photo.caption,
          };
        }),
      );

      setResolvedPhotos(resolved);
    } catch (err) {
      console.error('[PatientPhotosVM] Error resolving photos:', err);
      setError('Failed to load photos');
    } finally {
      setIsResolving(false);
    }
  }, [rawPhotos, patientId, service, isConnected, mediaCacheEnabled]);

  // Resolve on mount and when raw photos change
  useEffect(() => {
    resolvePhotos();
  }, [resolvePhotos]);

  const refresh = useCallback(async () => {
    await resolvePhotos();
  }, [resolvePhotos]);

  const openFullScreen = useCallback((index: number) => {
    setSelectedIndex(index);
  }, []);

  const closeFullScreen = useCallback(() => {
    setSelectedIndex(null);
  }, []);

  // Demo server only: what the visitor tried for this patient, newest first, ahead of the
  // stored photos (which are newest first too). Empty on every other server.
  const demoItems = useDemoChartMedia(patientId);
  const photos = useMemo(
    () =>
      demoItems.length > 0
        ? [...demoItems.map(demoPhoto).reverse(), ...resolvedPhotos]
        : resolvedPhotos,
    [demoItems, resolvedPhotos],
  );

  return {
    photos,
    isLoading: loadingMedia || isResolving,
    error,
    refresh,
    selectedIndex,
    openFullScreen,
    closeFullScreen,
  };
}
