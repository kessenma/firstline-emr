// apps/mobile/src/utils/telegramMedia.ts
// Turns the media list of a patient's Telegram chat into gallery items.
//
// Each file's address comes from the server's media route (MediaService.getSignedUrl,
// GET /api/media/get-signed-url), the same route the rest of the phone uses. The route answers
// 404 for a file this person may not open and for a missing file alike, so a refused file is
// simply "not available": it is left out of the gallery and counted, nothing more.

import { mapApiMediaType } from '@firstline/shared/media';
import type { MediaThumbnailItem } from '../components/ui/MediaThumbnail';

export interface TelegramMediaMessage {
  id?: string | null;
  type: string;
  mediaUrl?: string | null;
}

export interface ResolveTelegramMediaDeps {
  /** Copy kept on the phone (works offline), or null. */
  getCachedMedia: (fileKey: string) => Promise<string | null>;
  /** Signed address of a stored file, or null when the server refused or failed. */
  getSignedUrl: (fileKey: string) => Promise<string | null>;
  isConnected: boolean;
  /** Called for images that got an address, to keep a copy when the user allowed it. */
  cacheImage?: (fileKey: string) => void;
}

export interface ResolvedTelegramMedia {
  items: MediaThumbnailItem[];
  /** Files the server didn't give an address for while online. */
  unavailable: number;
}

export async function resolveTelegramMedia(
  media: TelegramMediaMessage[],
  deps: ResolveTelegramMediaDeps,
): Promise<ResolvedTelegramMedia> {
  const items: MediaThumbnailItem[] = [];
  let unavailable = 0;

  for (const msg of media) {
    if (!msg.mediaUrl) continue;
    const fileKey = msg.mediaUrl;
    const id = msg.id || fileKey;
    const type = mapApiMediaType(msg.type);

    let cached: string | null = null;
    try {
      cached = await deps.getCachedMedia(fileKey);
    } catch {
      cached = null;
    }
    if (cached) {
      items.push({ id, uri: cached, type });
      continue;
    }

    if (!deps.isConnected) continue;

    let url: string | null = null;
    try {
      url = await deps.getSignedUrl(fileKey);
    } catch {
      url = null;
    }
    if (!url) {
      unavailable += 1;
      continue;
    }
    items.push({ id, uri: url, type });
    if (type === 'image') deps.cacheImage?.(fileKey);
  }

  return { items, unavailable };
}

/** Banner text when some files couldn't be opened, or null when all could. */
export function unavailableMediaMessage(unavailable: number): string | null {
  if (unavailable <= 0) return null;
  return unavailable === 1 ? '1 file is not available' : `${unavailable} files are not available`;
}
