export const dynamic = "force-dynamic";

import type { NextRequest } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { storageService } from "@/lib/storage";
import { thumbKeyFor } from "@/lib/storage/thumbnails";
import { canViewMediaInDb } from "@/lib/storage/mediaAccessDb";
import { createMediaRoute } from "@/lib/storage/mediaRoute";

/**
 * GET /api/media/get-signed-url
 *
 * Unified endpoint for any media file in object storage.
 * Replaces the per-domain endpoints:
 *   - /api/internal-messages/get-media
 *   - /api/telegram-thread/get-media
 *   - /api/patient/[id]/get-photo-url
 *   - /api/missions/get-media
 *
 * Checks chart access for each file: the key's owner (patient, Telegram chat,
 * user, staff thread, mission…) decides who may open it — see
 * lib/storage/mediaAccess.ts. A file the viewer may not see, or a key with no
 * known owner, answers 404 like a missing file.
 *
 * @query filePath - File path in object storage (e.g. "prod/telegram/photos/123/photo.jpg"),
 *                  or a full (signed) storage URL
 * @query proxy   - If "true", streams the file through this endpoint, so the browser loads
 *                  it from the app's own origin (the PDF viewer frames it; Telegram audio)
 * @query variant - If "thumb", returns a URL for the derived thumbnail instead,
 *                  generating it on first request. Responds 200 with
 *                  { signedUrl: null, thumbStatus: "unavailable" } when no
 *                  thumbnail can be made — the original may still exist, so
 *                  clients show a "no preview" state, not a broken-file state.
 * @returns { signedUrl } or the file itself (proxy mode; 404 when it doesn't exist). The file
 *          goes out with the type found in its content and the headers every stored file
 *          gets (lib/storage/fileResponse.ts): shown in place when it is a picture, sound,
 *          video or PDF, saved as a download otherwise
 *
 * HEAD (same query): whether the file exists and may be opened, without sending
 * it; the PDF viewer asks first so a missing file shows a message.
 */
const route = createMediaRoute({
  getViewer: (request) => verifySessionFromRequest(request),
  canView: canViewMediaInDb,
  bucket: process.env.OBJECT_STORAGE_BUCKET,
  ensureThumbnail: (key) => storageService.ensureThumbnail(key),
  thumbKeyFor,
  getSignedUrl: (key, ttl) => storageService.getSignedUrl(key, ttl),
  getObjectStream: (key) => storageService.getObjectStream(key),
  objectExists: (key) => storageService.objectExists(key),
  getObjectStart: (key) => storageService.getObjectStart(key),
});

export async function GET(request: NextRequest) {
  return route.GET(request);
}

export async function HEAD(request: NextRequest) {
  return route.HEAD(request);
}
