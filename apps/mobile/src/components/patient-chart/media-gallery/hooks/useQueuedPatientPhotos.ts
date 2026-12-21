// apps/mobile/src/components/patient-chart/media-gallery/hooks/useQueuedPatientPhotos.ts
// This patient's photos waiting in the offline queue (ST-9), for the gallery's line: how many
// will go out once online, and the ones the server refused (with Discard).

import { useCallback } from 'react';
import { usePowerSync, usePowerSyncQuery } from '../../../../hooks/powersync';
import { TABLES } from '../../../../db/powerSyncSchema';
import { discardRefusedPhotos } from '../../../../services/patientPhotoQueue';
import { PATIENT_PHOTO_OPERATION, queuedPhotosLine } from '../../../../utils/patientPhotoQueue';

export function useQueuedPatientPhotos(patientId: string): {
  waiting: string | null;
  refused: string | null;
  discardRefused: () => Promise<void>;
} {
  const { service } = usePowerSync();
  const query = usePowerSyncQuery<{ id: string; error: string | null }>(
    `SELECT id, error FROM ${TABLES.OFFLINE_QUEUE} WHERE operation = ? AND record_id = ?`,
    [PATIENT_PHOTO_OPERATION, patientId],
    { enabled: !!patientId, refetchInterval: 5000 },
  );
  const { waiting, refused } = queuedPhotosLine(query.data ?? []);

  const discardRefused = useCallback(async () => {
    await discardRefusedPhotos(service, patientId);
    await query.refetch();
  }, [service, patientId, query]);

  return { waiting, refused, discardRefused };
}
