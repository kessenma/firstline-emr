// apps/web/lib/profile/imageUrl.ts
//
// A profile picture is stored as a storage key (uploads), a full URL (a sign-in provider's
// picture) or a path on this site (the demo seed's made-up pictures under public/). Only a
// storage key needs a signed URL before a browser or phone can show it.

import { storageService } from "@/lib/storage";

/** A value a browser can load as is: an http(s) URL or a path on this site. */
export function isDisplayableImage(value: string): boolean {
  return /^https?:\/\//i.test(value) || (value.startsWith("/") && !value.startsWith("//"));
}

/** A URL for `users.image`, or null when there is none or it can't be signed. */
export async function profileImageUrl(value: string | null | undefined, ttlSeconds = 86400): Promise<string | null> {
  if (!value) return null;
  if (isDisplayableImage(value)) return value;
  try {
    return await storageService.getSignedUrl(value, ttlSeconds);
  } catch {
    return null;
  }
}
