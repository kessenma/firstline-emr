// apps/mobile/src/utils/facePhotos.ts
// Faces with real photos (My cases Q31, round 2 follow-up). The server hands out each account's
// photo as a URL the phone can load: a signed link for an uploaded picture, or a path of the
// web app's own files (/assets/..., the demo's made-up pictures). They come with the case list
// (`assignments[].image`, room teams) and /api/users/directory (`users[].image`).
//
// The phone keeps the last URL it was given per account (services/facePhotos.ts stores this
// map), and the image library keeps the picture it showed on disk under that URL, so a face
// shown once still shows offline. With no URL, an expired one that was never shown, or no
// photo at all, the face shows initials.
//
// The synced `users.image` is a storage key, not something to load: the phone never builds a
// URL from it. Pure: no React Native imports.

/** One account's photo as last given by the server. */
export interface PhotoEntry {
  url: string;
  /** When the server gave it (ms). */
  at: number;
}

export type PhotoMap = Readonly<Record<string, PhotoEntry>>;

/** Signed links last a day (lib/profile/imageUrl.ts); a fresh set is asked for well before. */
export const PHOTO_REFRESH_MS = 6 * 60 * 60 * 1000;

/** At most this often while screens open and close (one directory read per mission). */
export const PHOTO_MIN_GAP_MS = 5 * 60 * 1000;

/** A path of the web app's own files (no "..", no query): the only relative kind accepted. */
const SITE_ASSET = /^\/assets\/(?:[A-Za-z0-9_-][A-Za-z0-9._-]*\/)*[A-Za-z0-9_-][A-Za-z0-9._-]*$/;

/**
 * The URL to load for an `image` value from a server answer, or null. Absolute https (or http
 * when the server itself is http, a development server) is taken as given; an /assets/ path
 * is put after the server's address. Anything else (a storage key, another path) is not loaded.
 */
export function photoUrlFrom(value: unknown, serverBase: string): string | null {
  if (typeof value !== 'string') return null;
  const v = value.trim();
  if (!v) return null;
  const base = serverBase.replace(/\/+$/, '');
  if (/^https:\/\//i.test(v)) return v;
  if (/^http:\/\//i.test(v)) return /^http:\/\//i.test(base) ? v : null;
  if (SITE_ASSET.test(v) && !v.split('/').includes('..') && /^https?:\/\//i.test(base)) return `${base}${v}`;
  return null;
}

/**
 * The map after a server answer: a URL replaces the one kept; null (the account has no photo,
 * or it can't be shown) removes it. Accounts the answer doesn't mention are kept.
 */
export function mergePhotos(map: PhotoMap, given: ReadonlyArray<{ userId: string; url: string | null }>, now: number): PhotoMap {
  let out: Record<string, PhotoEntry> | null = null;
  for (const g of given) {
    if (!g.userId) continue;
    const cur = map[g.userId];
    if (g.url ? cur?.url === g.url : !cur) continue;
    out ??= { ...map };
    if (g.url) out[g.userId] = { url: g.url, at: now };
    else delete out[g.userId];
  }
  return out ?? map;
}

/** The URL to show for an account, or null for initials. */
export function photoOf(map: PhotoMap, userId: string | null | undefined): string | null {
  return userId ? map[userId]?.url ?? null : null;
}

/** Whether to ask the server again: never asked, the links are getting old, and not just asked. */
export function photosDue(lastAskedAt: number | null, now: number, force = false): boolean {
  if (lastAskedAt === null) return true;
  if (now - lastAskedAt < PHOTO_MIN_GAP_MS) return false;
  return force || now - lastAskedAt >= PHOTO_REFRESH_MS;
}

/** Photos named in a case list answer (people on cases) or a room teams answer (`teams`). */
export function photosInCaseList(
  body: unknown,
  serverBase: string,
): Array<{ userId: string; url: string | null }> {
  const out: Array<{ userId: string; url: string | null }> = [];
  const b = body as { cases?: unknown; teams?: unknown } | null;
  const take = (p: unknown) => {
    const r = p as { userId?: unknown; image?: unknown } | null;
    // Only rows that carry the field speak for the account (rows read from sync don't).
    if (r && typeof r.userId === 'string' && r.userId && 'image' in r) out.push({ userId: r.userId, url: photoUrlFrom(r.image, serverBase) });
  };
  for (const c of Array.isArray(b?.cases) ? b!.cases : []) {
    const a = (c as { assignments?: unknown }).assignments;
    for (const x of Array.isArray(a) ? a : []) take(x);
  }
  for (const t of Array.isArray(b?.teams) ? b!.teams : []) {
    const r = t as { surgeon?: unknown; anesthesia?: unknown; assistant?: unknown };
    for (const x of [r.surgeon, r.anesthesia, r.assistant]) take(x);
  }
  return out;
}

/** Photos in a /api/users/directory page. */
export function photosInDirectory(body: unknown, serverBase: string): Array<{ userId: string; url: string | null }> {
  const users = (body as { users?: unknown } | null)?.users;
  return (Array.isArray(users) ? users : [])
    .map((u) => u as { id?: unknown; image?: unknown })
    .filter((u) => typeof u.id === 'string' && !!u.id && 'image' in u)
    .map((u) => ({ userId: u.id as string, url: photoUrlFrom(u.image, serverBase) }));
}

export function parsePhotoMap(raw: string | null | undefined): PhotoMap {
  if (!raw) return {};
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, PhotoEntry> = {};
    for (const [k, v] of Object.entries(o ?? {})) {
      const e = v as { url?: unknown; at?: unknown } | null;
      if (e && typeof e.url === 'string' && typeof e.at === 'number') out[k] = { url: e.url, at: e.at };
    }
    return out;
  } catch {
    return {};
  }
}
