// apps/mobile/src/hooks/usePatientPhotoQueueDrain.ts
// Sends the patient photos queued offline (services/patientPhotoQueue.ts) while the app is
// signed in: when the phone comes online, right after a photo is queued, and every minute
// while photos wait (a run stops at the first one that gets no answer). Mounted once, in
// MainNavigator, so a photo for any patient goes out without its chart being open. When a
// backlog has gone out it shows ONE quiet toast ("Uploaded 3 photos taken offline."), never
// one per photo, and nothing when nothing was waiting.

import { useEffect, useState } from 'react';
import { usePowerSync, useSyncConnection } from './powersync';
import { drainQueuedPatientPhotos } from '../services/patientPhotoQueue';
import { photoQueueEvents } from '../services/patientPhotoQueueEvents';
import { uploadsBlockedInDemo } from '../services/demoUploads';
import { useOptionalToast } from './useToast';

const RETRY_EVERY_MS = 60_000;

export function usePatientPhotoQueueDrain(enabled: boolean): void {
  const { service, isInitialized } = usePowerSync();
  const { isConnected } = useSyncConnection();
  const [tick, setTick] = useState(0);
  const toast = useOptionalToast()?.toast;

  useEffect(() => photoQueueEvents.onQueued(() => setTick(t => t + 1)), []);

  useEffect(() => {
    if (!toast) return undefined;
    return photoQueueEvents.onBacklogSent(summary =>
      toast({ title: summary, variant: 'default', duration: 4000 }),
    );
  }, [toast]);

  useEffect(() => {
    if (!enabled || !isConnected) return;
    const timer = setInterval(() => setTick(t => t + 1), RETRY_EVERY_MS);
    return () => clearInterval(timer);
  }, [enabled, isConnected]);

  useEffect(() => {
    if (!enabled || !isConnected || !isInitialized || uploadsBlockedInDemo()) return;
    drainQueuedPatientPhotos(service)
      .then(summary => {
        if (summary.sent || summary.refused) {
          console.log(`[PhotoQueue] sent ${summary.sent}, refused ${summary.refused}`);
        }
      })
      .catch(err => console.warn('[PhotoQueue] drain failed:', err instanceof Error ? err.message : err));
  }, [enabled, isConnected, isInitialized, service, tick]);
}
