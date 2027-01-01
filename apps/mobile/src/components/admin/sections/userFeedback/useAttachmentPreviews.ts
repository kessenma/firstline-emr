// apps/mobile/src/components/admin/sections/userFeedback/useAttachmentPreviews.ts
// Image previews for a feedback item's attachments, through the local media cache
// (services/MediaService.ts: memory, then the local `media_cache` table, then a download).
//
// The cache needs a database whose `query(sql, params)` returns rows. That is the
// PowerSyncService (usePowerSync().service), as hooks/useResolvedMediaUri.ts passes it. The raw
// PowerSyncDatabase is not: its `query` builds a watched query from one `{ sql, parameters }`
// object, so every cache read missed without an error and each preview downloaded again.
import { useEffect, useState } from 'react';
import { usePowerSync } from '../../../../hooks/powersync';
import { fetchMedia } from '../../../../services/MediaService';
import { errorForLog } from '../../../../utils/logSafe';

export interface FeedbackAttachment {
  filePath: string;
  fileName: string;
  fileSize: number;
  contentType: string;
}

export function useAttachmentPreviews(
  itemId: string | undefined,
  attachments: readonly FeedbackAttachment[] | undefined,
  open: boolean,
): { previews: Record<string, string>; isLoading: boolean } {
  const { service } = usePowerSync();
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    let isCancelled = false;

    const resolve = async () => {
      const images = (attachments ?? []).filter(
        (att) => att.filePath && att.contentType?.startsWith('image/'),
      );
      if (!open || images.length === 0 || !service) {
        setPreviews({});
        return;
      }

      setPreviews({});
      setIsLoading(true);
      try {
        const resolved = await Promise.all(
          images.map(async (att) => ({ filePath: att.filePath, uri: await fetchMedia(att.filePath, service) })),
        );
        if (isCancelled) return;
        const next: Record<string, string> = {};
        resolved.forEach((item) => {
          if (item.uri) next[item.filePath] = item.uri;
        });
        setPreviews(next);
      } catch (error) {
        console.error('[UserFeedbackView] Failed to resolve attachment previews:', errorForLog(error));
      } finally {
        if (!isCancelled) setIsLoading(false);
      }
    };

    resolve();
    return () => {
      isCancelled = true;
    };
    // The item's id stands for its attachments (a new array on every render).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemId, open, service]);

  return { previews, isLoading };
}
