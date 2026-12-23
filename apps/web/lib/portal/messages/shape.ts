// apps/web/lib/portal/messages/shape.ts
//
// Pure rules of the portal conversation (docs/features/patient-portal/phases/5-portal-chat.md):
// how a stored chat message becomes a PortalMessage, which stored address is a file the portal
// may show, which staff text is a video-call invite (a Join card) or a prescription (its card,
// prescriptionCard.ts), and the ids that make a resend idempotent. No database here; store.ts
// reads and writes.

import { createHash } from "crypto";
import type { MessageVia, PortalMessage } from "@firstline/shared/patient-portal";
import { mediaOwnerFromKey } from "@/lib/storage/mediaAccess";
import type { StoredPrescriptionCard } from "./prescriptionCard";

/** One page of the conversation (contract: `?before=<iso>&limit=50`). */
export const PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 100;
/** A poll (`?after=`) answers at most this many messages. */
export const MAX_AFTER = 200;
/**
 * A poll looks this far behind `after`: the bot stores a Telegram message with the time
 * Telegram gave it, which can be a little older than messages the page already has. The page
 * drops the ones it knows by id.
 */
export const AFTER_LOOKBACK_MS = 2 * 60_000;

/** The sender name the bot and the portal store for the patient's own messages. */
export const PATIENT_SENDER = "patient";

/** One stored message, as the portal reads it (telegram_messages plus the thread's extras). */
export interface StoredChatMessage {
  id: string;
  at: Date;
  sender: string;
  type: string;
  text: string;
  mediaUrl: string | null;
  /** Staff text as written, before the send-time translation (the stored text is what was sent). */
  originalMessage: string | null;
  via: MessageVia | null;
  /** A prescription card the message carries (deliver.ts, portal patients only). */
  card?: StoredPrescriptionCard | null;
}

/** Texts the bot and the senders store for a file without a caption. */
const PLACEHOLDER_TEXT = /^(?:\[(?:Image|Video|Audio|File)\]|Image|Audio message)$/i;
/** The audio signature deliver.ts stores (`Audio message - Sent by Name`, `<caption> - Sent by Name`). */
const AUDIO_SIGNATURE = /^Audio message - Sent by [\s\S]*$/;

function portalType(type: string): PortalMessage["type"] {
  switch (type) {
    case "image":
    case "audio":
    case "video":
    case "file":
      return type;
    default:
      return "text";
  }
}

/**
 * The object key of a stored file address, when it is a Telegram chat file (the only files a
 * conversation holds, F22). Stored addresses are keys (`dev/telegram/photos/<chat>/…`, the bot's
 * `dev/images/<chat>/…`) or a signed URL without its query (`https://host/<bucket>/<key>`).
 */
export function mediaKeyOf(mediaUrl: string | null | undefined, bucket: string | undefined): string | null {
  const raw = (mediaUrl ?? "").trim();
  if (!raw) return null;
  let key = raw;
  if (/^https?:\/\//i.test(raw)) {
    let path: string;
    try {
      path = decodeURIComponent(new URL(raw).pathname.replace(/^\/+/, ""));
    } catch {
      return null;
    }
    key = bucket && path.startsWith(`${bucket}/`) ? path.slice(bucket.length + 1) : path;
  }
  return mediaOwnerFromKey(key).kind === "telegram" ? key : null;
}

/** The chat a key belongs to, or null when it isn't a Telegram chat file. */
export function chatOfMediaKey(key: string): string | null {
  const owner = mediaOwnerFromKey(key);
  return owner.kind === "telegram" ? owner.chatId : null;
}

/**
 * The video-call link of an invite (buildInviteMessage in @firstline/shared/video-call puts it on
 * the last line), when it points at this server's own `/call?invite=…` page (`ownOrigins`: the
 * addresses this server builds links with). Links to anywhere else stay plain text.
 */
export function callInviteUrl(text: string, ownOrigins: readonly string[]): string | null {
  if (ownOrigins.length === 0) return null;
  const last = text.trim().split(/\r?\n/).pop()?.trim() ?? "";
  if (!last || /\s/.test(last)) return null;
  let url: URL;
  try {
    url = new URL(last);
  } catch {
    return null;
  }
  if (!ownOrigins.includes(url.origin) || url.pathname !== "/call" || !url.searchParams.get("invite")) return null;
  return url.toString();
}

/**
 * Staff texts carry the Telegram signature (`<text>\n\n-- Name`, or `-- Name` as its own message,
 * lib/telegram-signature.ts). The portal names the sender above each bubble, so it drops the
 * signature of the message's own sender; any other text stays as stored.
 */
export function withoutSignature(text: string, sender: string): string {
  const signature = `-- ${sender}`;
  if (text.trim() === signature) return "";
  return text.endsWith(`\n\n${signature}`) ? text.slice(0, -(signature.length + 2)) : text;
}

/** A stored message the portal leaves out: a signature sent as its own message. */
export function isSignatureOnly(m: Pick<StoredChatMessage, "sender" | "type" | "text">): boolean {
  return m.sender !== PATIENT_SENDER && m.type === "text" && m.text.trim() === `-- ${m.sender}`;
}

/** The invite text without its link line (the card shows the button instead). */
function withoutLastLine(text: string): string {
  const lines = text.trim().split(/\r?\n/);
  lines.pop();
  return lines.join("\n").trim();
}

/** A stored message as the portal shows it. */
export function toPortalMessage(
  m: StoredChatMessage,
  opts: { bucket: string | undefined; ownOrigins: readonly string[] },
): PortalMessage {
  const mine = m.sender === PATIENT_SENDER;
  const type = portalType(m.type);
  if (!mine && type === "text" && m.card) {
    // A prescription card: the line as the patient got it (in their language), and Open.
    return {
      id: m.id,
      at: m.at.toISOString(),
      from: "care_team",
      senderName: m.sender || null,
      type,
      text: withoutSignature(m.text ?? "", m.sender),
      translatedText: null,
      mediaKey: null,
      via: m.via,
      card: { kind: "prescription", id: m.card.id },
    };
  }
  const mediaKey = type === "text" ? null : mediaKeyOf(m.mediaUrl, opts.bucket);
  let text = mine ? (m.text ?? "") : withoutSignature(m.text ?? "", m.sender);
  if (type !== "text" && (PLACEHOLDER_TEXT.test(text.trim()) || (type === "audio" && AUDIO_SIGNATURE.test(text.trim())))) {
    text = "";
  }
  let translatedText: string | null = null;
  if (!mine && type === "text" && m.originalMessage && m.originalMessage.trim() && m.originalMessage !== text) {
    // What the patient got is the translation; the staff member's own words are the original.
    translatedText = text;
    text = m.originalMessage;
  }
  const message: PortalMessage = {
    id: m.id,
    at: m.at.toISOString(),
    from: mine ? "me" : "care_team",
    senderName: mine ? null : m.sender || null,
    type,
    text,
    translatedText,
    mediaKey,
    via: m.via,
  };
  if (!mine && type === "text") {
    const url = callInviteUrl(translatedText ?? text, opts.ownOrigins);
    if (url) {
      message.card = { kind: "call", url };
      message.text = withoutLastLine(text);
      if (translatedText !== null) message.translatedText = withoutLastLine(translatedText);
    }
  }
  return message;
}

/** A client id: what the page makes per message (8-64 letters, digits, `-`, `_`). */
export function isClientId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(value);
}

/**
 * The stored id of a patient's message, from the page's client id: the same message sent twice
 * (a retry after a lost answer) gets the same id, so it is stored once.
 */
export function portalMessageId(patientId: string, clientId: string): string {
  const hex = createHash("sha256").update(`portal-message:${patientId}:${clientId}`).digest("hex");
  // UUID layout, version 5 style (name-based), RFC 4122 variant.
  const variant = ((parseInt(hex[16]!, 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** A date from a query or body value (ISO 8601), or null. */
export function parseIsoDate(value: unknown): Date | null {
  if (typeof value !== "string" || value.length > 40 || !/^\d{4}-\d{2}-\d{2}T/.test(value)) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** The text a patient may send: trimmed, 1-4000 characters. */
export const MAX_TEXT = 4000;
export function cleanMessageText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/\r\n/g, "\n").trim();
  if (!text || [...text].length > MAX_TEXT) return null;
  return text;
}

/** Upload limits for the portal's own uploads. */
export const MAX_PHOTO_BYTES = 15 * 1024 * 1024;
export const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
export const MAX_AUDIO_SECONDS = 10 * 60;

const PHOTO_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
  "image/gif": "gif",
};
const AUDIO_TYPES: Record<string, string> = {
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/aac": "aac",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
};
// Bun's FormData (production runs `bun server.js`) names a file's type from its name, not from the
// part's own Content-Type: the portal's `voice.webm` arrives as video/webm, `voice.wav` as
// audio/x-wav, `voice.aac` as audio/x-aac. Read those as the audio type the client sent.
const AUDIO_ALIASES: Record<string, string> = {
  "video/webm": "audio/webm",
  "audio/x-wav": "audio/wav",
  "audio/wave": "audio/wav",
  "audio/x-aac": "audio/aac",
};

/** The stored content type and file extension of an upload, or null for a type not taken. */
export function acceptedUpload(kind: "photo" | "audio", contentType: string): { contentType: string; ext: string } | null {
  const given = contentType.split(";")[0]!.trim().toLowerCase();
  const base = kind === "audio" ? (AUDIO_ALIASES[given] ?? given) : given;
  const ext = (kind === "photo" ? PHOTO_TYPES : AUDIO_TYPES)[base];
  return ext ? { contentType: base, ext } : null;
}