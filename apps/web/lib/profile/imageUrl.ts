// apps/web/lib/profile/imageUrl.ts
//
// A profile picture (`users.image`) is stored as a storage key (uploads). The demo seed's
// made-up pictures are files of this app under /assets/ (public/assets/...), which a browser
// loads as they are. Only those two kinds are shown: a storage key is signed, an /assets/ path
// is passed through, and anything else (a full URL, another path) is never handed to a browser
// by the answers that use profileImageUrl.

import { storageService } from "@/lib/storage";

/** A path to one of the app's own files under /assets/ (no "..", no other host, no query). */
const SITE_ASSET = /^\/assets\/(?:[A-Za-z0-9_-][A-Za-z0-9._-]*\/)*[A-Za-z0-9_-][A-Za-z0-9._-]*$/;

/** An app file under /assets/: shown as it is, never sent for signing. */
export function isSiteAsset(value: string): boolean {
  return SITE_ASSET.test(value) && !value.split("/").includes("..");
}

/** A full URL (http, https or protocol-relative): not a storage key. */
export function isFullUrl(value: string): boolean {
  return /^(?:https?:)?\/\//i.test(value);
}

/** A URL for `users.image`, or null when there is none, it is of another kind, or can't be signed. */
export async function profileImageUrl(value: string | null | undefined, ttlSeconds = 86400): Promise<string | null> {
  if (!value) return null;
  if (isSiteAsset(value)) return value;
  if (isFullUrl(value) || value.startsWith("/")) return null;
  try {
    return await storageService.getSignedUrl(value, ttlSeconds);
  } catch {
    return null;
  }
}
