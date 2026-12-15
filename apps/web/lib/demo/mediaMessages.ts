// apps/web/lib/demo/mediaMessages.ts
//
// A demo keeps photos and voice notes on the visitor's device (plan D10), so a
// message saved on a demo is text only. Routes that save a message from JSON
// ask this before storing it; the upload routes are refused by the policy.

const MEDIA_TYPES = new Set([
  "image",
  "photo",
  "audio",
  "voice",
  "video",
  "document",
  "file",
]);

/** True when a message body names a file: by its type, or by an address. */
export function messageCarriesMedia(body: unknown): boolean {
  if (!body || typeof body !== "object") return false;
  const { type, mediaUrl } = body as { type?: unknown; mediaUrl?: unknown };
  if (typeof type === "string" && MEDIA_TYPES.has(type.trim().toLowerCase())) {
    return true;
  }
  if (mediaUrl === undefined || mediaUrl === null) return false;
  if (typeof mediaUrl === "string") return mediaUrl.trim() !== "";
  return true;
}
