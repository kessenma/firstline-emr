// apps/mobile/src/hooks/useFacePhotos.ts
// Staff photo URLs for faces (utils/facePhotos.ts, services/facePhotos.ts): the kept map, and a
// refresh from the server when the phone is connected (at most every few minutes; the links
// are asked for again well before they expire). Offline the kept URLs are shown.
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { useSyncConnection } from './powersync';
import { facePhotos, refreshFacePhotos } from '../services/facePhotos';
import { photoOf } from '../utils/facePhotos';
import type { ImageOf } from '../utils/myCases/faces';

export function useFacePhotos(missionIds: readonly string[], enabled = true): ImageOf {
  const map = useSyncExternalStore(facePhotos.subscribe, facePhotos.current);
  const { isConnected } = useSyncConnection();
  const key = [...missionIds].sort().join(',');
  useEffect(() => {
    if (!enabled || !isConnected) return;
    void refreshFacePhotos(key ? key.split(',') : []);
  }, [enabled, isConnected, key]);
  return useMemo<ImageOf>(() => (userId) => photoOf(map, userId), [map]);
}
