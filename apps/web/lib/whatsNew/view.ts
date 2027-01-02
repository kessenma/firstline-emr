// lib/whatsNew/view.ts
//
// What the web's What's new page and the side menu's dot show for one person
// (docs/features/versions-and-whats-new/whats-new-in-the-apps.md, W2, W3, W6, W11). Pure: the
// data, the server's version and the stored seen set come in as arguments, so tests run on
// packages/shared/src/whatsNew/fixture.json. The page (app/whats-new) and the dot's route
// (app/api/whats-new) pass the real file through lib/whatsNew/server.ts.

import {
  forReader,
  hasNewLines,
  isNewLine,
  lineKey,
  markSeen,
  parseSeen,
  serializeSeen,
  webReleases,
  type ReleaseView,
  type WhatsNew,
  type WhatsNewLine,
  type WhatsNewPlatform,
  type WhatsNewReader,
} from "@firstline/shared/whatsNew";

/** The web page lists web and phone lines, each with a small tag (W2). */
export const WEB_PAGE_PLATFORMS: readonly WhatsNewPlatform[] = ["web", "phone"];

/** Admins read staff and admin lines; everyone else staff lines (W2). */
export function readerFor(isAdmin: boolean | null | undefined): WhatsNewReader {
  return isAdmin === true ? "admin" : "staff";
}

export interface WhatsNewPage {
  /** Shown open, newest first: "Not released yet" when it applies, then the running release. */
  open: ReleaseView[];
  /** Earlier releases, newest first: shown folded. */
  earlier: ReleaseView[];
  /** Keys of the open lines this person hasn't read: the "New" tags. */
  newKeys: string[];
  /** The seen set to store once the page is shown (the open lines' keys). */
  seen: string[];
  /** False when the stored set already equals `seen`: nothing to write. */
  save: boolean;
}

function openLinesOf(open: readonly ReleaseView[]): WhatsNewLine[] {
  return open.flatMap((v) => v.lines);
}

/**
 * The page for one reader. `storedSeen` is `user_settings.whats_new_seen` as stored (null:
 * never opened). Tags go on open lines only: earlier releases are folded and were current
 * before this person's last look, or before they had an account.
 */
export function whatsNewPage(
  whatsNew: WhatsNew,
  serverVersion: string | null | undefined,
  reader: WhatsNewReader,
  storedSeen: unknown,
): WhatsNewPage {
  const split = webReleases(whatsNew, serverVersion);
  const open = forReader(split.open, reader, WEB_PAGE_PLATFORMS);
  const earlier = forReader(split.earlier, reader, WEB_PAGE_PLATFORMS);
  const lines = openLinesOf(open);
  const stored = parseSeen(storedSeen);
  const seen = markSeen(lines);
  const newKeys = [...new Set(lines.filter((l) => isNewLine(l, stored)).map((l) => lineKey(l.text)))].sort();
  const save = stored === null ? lines.length > 0 : serializeSeen(stored) !== serializeSeen(seen);
  return { open, earlier, newKeys, seen, save };
}

/** The side menu's dot: one of this person's open lines isn't in their seen set (W6). */
export function whatsNewDot(
  whatsNew: WhatsNew,
  serverVersion: string | null | undefined,
  reader: WhatsNewReader,
  storedSeen: unknown,
): boolean {
  const open = forReader(webReleases(whatsNew, serverVersion).open, reader, WEB_PAGE_PLATFORMS);
  return hasNewLines(openLinesOf(open), parseSeen(storedSeen));
}

/** More keys than any open release holds; a longer list is refused rather than stored. */
export const MAX_SEEN_KEYS = 2000;

export type SeenFromRequest = { ok: true; stored: string | null } | { ok: false };

/**
 * `whatsNewSeen` as sent to PATCH /api/user-settings/{id}: null, or a list of line keys
 * (8 hex characters each). Anything else is refused, not cleaned up: parseSeen reads a broken
 * stored value as "nothing seen", which is right for reading and wrong for accepting.
 */
export function seenFromRequest(value: unknown): SeenFromRequest {
  if (value === null) return { ok: true, stored: null };
  if (!Array.isArray(value) || value.length > MAX_SEEN_KEYS) return { ok: false };
  const keys = parseSeen(value) ?? [];
  if (keys.length !== new Set(value).size) return { ok: false };
  return { ok: true, stored: serializeSeen(keys) };
}
