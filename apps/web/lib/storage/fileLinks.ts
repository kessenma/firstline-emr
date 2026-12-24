// apps/web/lib/storage/fileLinks.ts
//
// Links to stored files that this server answers itself. A client that needs a
// stored file (a browser, a phone, Telegram fetching a photo) gets a link of the form
//
//   <server address>/api/media/file/<ticket>/<file name>
//
// The ticket names one storage key and the moment it stops working, signed with a
// key derived from the server's sign-in secret (NEXTAUTH_SECRET, which every server
// has), HMAC-SHA256. Whoever holds the link may open that one file until it expires,
// like the storage links it replaces; nobody can make one for another file or move
// the time. The route that answers it (app/api/media/file/[ticket]/[name]) streams
// the file with the headers of fileResponse.ts and answers byte ranges.
//
// The file name at the end is for the client (players and viewers read the type from
// it); the route reads only the ticket.

import { createHmac, timingSafeEqual } from "node:crypto";

export const FILE_LINK_PATH = "/api/media/file";
/** What a link lives for unless the caller asks otherwise. */
export const FILE_LINK_SECONDS = 3600;
/** The longest a link may live (the storage links had the same ceiling). */
export const FILE_LINK_MAX_SECONDS = 7 * 24 * 3600;

const LABEL = "firstline stored-file link v1";

type Env = Record<string, string | undefined>;

/** The key tickets are signed with, derived from the server's sign-in secret; null without one. */
function ticketKey(env: Env): Buffer | null {
  const secret = env.NEXTAUTH_SECRET?.trim() || env.JWT_SECRET?.trim();
  if (!secret) return null;
  return createHmac("sha256", secret).update(LABEL).digest();
}

function tag(key: Buffer, payload: string): string {
  return createHmac("sha256", key).update(payload).digest("base64url");
}

/**
 * A ticket for `storageKey` that works until `expiresAt` (seconds since 1970).
 * Throws when the server has no secret to sign with.
 */
export function signFileTicket(storageKey: string, expiresAt: number, env: Env = process.env): string {
  const key = ticketKey(env);
  if (!key) throw new Error("No server secret to sign file links with (NEXTAUTH_SECRET)");
  const payload = `${Math.floor(expiresAt).toString(36)}.${Buffer.from(storageKey, "utf8").toString("base64url")}`;
  return `${payload}.${tag(key, payload)}`;
}

export type TicketReading =
  | { ok: true; storageKey: string; expiresAt: number }
  | { ok: false; reason: "malformed" | "altered" | "expired" };

/** What a ticket says, once its signature is checked. `nowMs` is for tests. */
export function readFileTicket(ticket: string, nowMs: number = Date.now(), env: Env = process.env): TicketReading {
  const parts = ticket.split(".");
  if (parts.length !== 3 || !/^[0-9a-z]{1,12}$/.test(parts[0]) || !/^[A-Za-z0-9_-]+$/.test(parts[1])) {
    return { ok: false, reason: "malformed" };
  }
  const key = ticketKey(env);
  if (!key) return { ok: false, reason: "altered" };
  const expected = Buffer.from(tag(key, `${parts[0]}.${parts[1]}`));
  const given = Buffer.from(parts[2]);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return { ok: false, reason: "altered" };
  }
  const storageKey = Buffer.from(parts[1], "base64url").toString("utf8");
  const expiresAt = parseInt(parts[0], 36);
  if (!storageKey || !Number.isFinite(expiresAt)) return { ok: false, reason: "malformed" };
  if (expiresAt * 1000 <= nowMs) return { ok: false, reason: "expired" };
  return { ok: true, storageKey, expiresAt };
}

/**
 * The address links start with: this server's own public address (NEXTAUTH_URL, which
 * sign-in needs anyway), else PUBLIC_URL. Phones, Telegram and old app builds need a full
 * address; with neither set the link is a path on this server.
 */
export function fileLinkBase(env: Env = process.env): string {
  for (const candidate of [env.NEXTAUTH_URL, env.PUBLIC_URL]) {
    const value = candidate?.trim();
    if (value && /^https?:\/\/[^\s/]+/i.test(value)) return value.replace(/\/+$/, "");
  }
  return "";
}

/** The last part of a storage key, for the end of the link. */
function linkName(storageKey: string): string {
  return encodeURIComponent(storageKey.split("/").pop() || "file");
}

/** A link to the stored file at `storageKey`, working for `seconds`. */
export function fileLink(
  storageKey: string,
  seconds: number = FILE_LINK_SECONDS,
  options: { base?: string; nowMs?: number; env?: Env } = {},
): string {
  const env = options.env ?? process.env;
  const life = Math.min(Math.max(Math.floor(seconds), 1), FILE_LINK_MAX_SECONDS);
  const expiresAt = Math.floor((options.nowMs ?? Date.now()) / 1000) + life;
  const base = options.base ?? fileLinkBase(env);
  return `${base}${FILE_LINK_PATH}/${signFileTicket(storageKey, expiresAt, env)}/${linkName(storageKey)}`;
}

/** The ticket in a link's path (full address or path), or null when it is not a file link. */
export function ticketOfLink(link: string): string | null {
  let path = link;
  if (/^https?:\/\//i.test(link)) {
    try {
      path = new URL(link).pathname;
    } catch {
      return null;
    }
  }
  path = path.split("?")[0].split("#")[0];
  if (!path.startsWith(`${FILE_LINK_PATH}/`)) return null;
  const ticket = path.slice(FILE_LINK_PATH.length + 1).split("/")[0];
  return ticket || null;
}

/**
 * The storage key a file link names, when the link is one of this server's (its signature
 * holds), even after it expired: callers that get a link back (a client sending the link it
 * was given) check access or issue a fresh link themselves. Null for anything else.
 */
export function keyOfFileLink(link: string, env: Env = process.env): string | null {
  const ticket = ticketOfLink(link);
  if (!ticket) return null;
  const reading = readFileTicket(ticket, 0, env);
  return reading.ok ? reading.storageKey : null;
}
