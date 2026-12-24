// apps/web/lib/storage/fileRules.ts
//
// What a file is, told from its first bytes, and what an upload may be.
//
//  1. A file's type is read from its content. `sniffFile` knows the first
//     bytes of the pictures, sound, video and documents Firstline stores, and
//     `servedFileType` turns that into the content type a stored file is
//     served with (lib/storage/fileResponse.ts). The type a client states for
//     a file (`file.type`, the name's extension) is never stored or served as
//     it is.
//  2. Every upload route reads its request body up to a size limit and no
//     further (`uploadBody`). The limits are generous defaults an organization
//     can raise or lower (`UPLOAD_MAX_PHOTO_MB`, `UPLOAD_MAX_AUDIO_MB`,
//     `UPLOAD_MAX_DOCUMENT_MB`; registry: packages/shared/src/server-config).
//  3. Every upload route says which kinds of file it takes and stores the type
//     found in the content (`checkUploadedFile`). A file whose content is not
//     one of those kinds is refused.
//
// No storage or database imports, so everything here is unit-tested.

import { positiveNumber } from "@/lib/backup/parts/limits";

const MB = 1024 * 1024;

// ─────────────────────────────────────────────────────────────────────────
// File types, from the first bytes
// ─────────────────────────────────────────────────────────────────────────

/** How many leading bytes the checks look at. */
export const FILE_START_BYTES = 4096;

export type FileFormat =
  | "jpeg" | "png" | "gif" | "webp" | "heic" | "heif" | "avif" | "bmp" | "tiff"
  | "pdf"
  | "wav" | "mp3" | "aac" | "flac" | "caf" | "amr" | "aiff" | "m4a"
  | "ogg" | "webm" | "mp4" | "3gp"
  | "mov" | "mkv" | "avi"
  | "zip" | "ole";

const IMAGE_TYPES: Partial<Record<FileFormat, string>> = {
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
  avif: "image/avif",
  bmp: "image/bmp",
  tiff: "image/tiff",
};

/** Formats that only ever hold sound. */
const AUDIO_ONLY_TYPES: Partial<Record<FileFormat, string>> = {
  wav: "audio/wav",
  mp3: "audio/mpeg",
  aac: "audio/aac",
  flac: "audio/flac",
  caf: "audio/x-caf",
  amr: "audio/amr",
  aiff: "audio/aiff",
  m4a: "audio/mp4",
};

/** Containers that hold sound alone or sound with pictures: [as audio, as video]. */
const EITHER_TYPES: Partial<Record<FileFormat, [string, string]>> = {
  ogg: ["audio/ogg", "video/ogg"],
  webm: ["audio/webm", "video/webm"],
  mp4: ["audio/mp4", "video/mp4"],
  "3gp": ["audio/3gpp", "video/3gpp"],
};

const VIDEO_ONLY_TYPES: Partial<Record<FileFormat, string>> = {
  mov: "video/quicktime",
  mkv: "video/x-matroska",
  avi: "video/x-msvideo",
};

const PDF_TYPE = "application/pdf";

/** What is sent for a file that is none of the types below: the browser saves it. */
export const DOWNLOAD_ONLY_TYPE = "application/octet-stream";

/**
 * The content types a browser may show in place: plain pictures, sound, video
 * and PDF. Nothing here can carry a script that runs in a page (no HTML, no
 * SVG, no XML).
 */
export const SHOWN_IN_PLACE_TYPES: ReadonlySet<string> = new Set([
  ...Object.values(IMAGE_TYPES),
  ...Object.values(AUDIO_ONLY_TYPES),
  ...Object.values(EITHER_TYPES).flat(),
  ...Object.values(VIDEO_ONLY_TYPES),
  PDF_TYPE,
]);

function ascii(bytes: Uint8Array, at: number, text: string): boolean {
  if (bytes.length < at + text.length) return false;
  for (let i = 0; i < text.length; i++) {
    if (bytes[at + i] !== text.charCodeAt(i)) return false;
  }
  return true;
}

function startsWith(bytes: Uint8Array, signature: number[]): boolean {
  if (bytes.length < signature.length) return false;
  return signature.every((b, i) => bytes[i] === b);
}

/** Brands of the ISO media container ("ftyp" box) that name something other than MP4. */
function isoBrandFormat(brand: string): FileFormat {
  if (["heic", "heix", "hevc", "hevx", "heim", "heis"].includes(brand)) return "heic";
  if (brand === "mif1" || brand === "msf1") return "heif";
  if (brand === "avif" || brand === "avis") return "avif";
  if (brand === "M4A " || brand === "M4B ") return "m4a";
  if (brand === "qt  ") return "mov";
  if (brand.startsWith("3gp") || brand.startsWith("3g2")) return "3gp";
  return "mp4";
}

/**
 * A PDF header ("%PDF-1.7") in the first 1024 bytes. PDF readers accept a
 * header that is not at the very start, and some scanners write files that way.
 */
function hasPdfHeader(bytes: Uint8Array): boolean {
  const end = Math.min(bytes.length, 1024) - 8;
  for (let at = 0; at <= end; at++) {
    if (bytes[at] !== 0x25 || !ascii(bytes, at, "%PDF-")) continue;
    const digit = (b: number) => b >= 0x30 && b <= 0x39;
    if (digit(bytes[at + 5]) && bytes[at + 6] === 0x2e && digit(bytes[at + 7])) return true;
  }
  return false;
}

/** An MPEG audio frame header (MP3 and its older layers) or an AAC stream header. */
function mpegAudio(bytes: Uint8Array): FileFormat | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || (bytes[1] & 0xe0) !== 0xe0) return null;
  // FF FE and FF FF open UTF-16 text and padding, not a sound file anyone records today.
  if (bytes[1] >= 0xfe) return null;
  const version = (bytes[1] >> 3) & 0x03;
  const layer = (bytes[1] >> 1) & 0x03;
  const rate = (bytes[2] >> 2) & 0x03;
  if (layer === 0) {
    // AAC in an ADTS stream: 12 sync bits, layer 00, a known sample rate.
    return (bytes[1] & 0xf0) === 0xf0 && ((bytes[2] >> 2) & 0x0f) < 13 ? "aac" : null;
  }
  const bitrate = bytes[2] >> 4;
  if (version === 1 || bitrate === 0x0f || bitrate === 0 || rate === 3) return null;
  return "mp3";
}

/**
 * The format of a file, from its first bytes; null when they are none of the
 * formats Firstline knows. Give it the first `FILE_START_BYTES` of the file
 * (fewer when the file is shorter).
 */
export function sniffFile(start: Uint8Array): FileFormat | null {
  const b = start;
  if (startsWith(b, [0xff, 0xd8, 0xff])) return "jpeg";
  if (startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (ascii(b, 0, "GIF87a") || ascii(b, 0, "GIF89a")) return "gif";
  if (ascii(b, 0, "RIFF") || ascii(b, 0, "RF64")) {
    if (ascii(b, 8, "WEBP")) return ascii(b, 0, "RIFF") ? "webp" : null;
    if (ascii(b, 8, "WAVE")) return "wav";
    if (ascii(b, 8, "AVI ")) return "avi";
    return null;
  }
  if (ascii(b, 0, "%PDF-")) return "pdf";
  if (ascii(b, 4, "ftyp") && b.length >= 12) {
    return isoBrandFormat(String.fromCharCode(b[8], b[9], b[10], b[11]));
  }
  // QuickTime files written without a "ftyp" box start with one of these.
  if (["moov", "mdat", "wide"].some((box) => ascii(b, 4, box)) && b[0] === 0) return "mov";
  if (ascii(b, 0, "OggS")) return "ogg";
  if (startsWith(b, [0x1a, 0x45, 0xdf, 0xa3])) {
    // The Matroska family. A WebM file names itself in the header.
    const header = String.fromCharCode(...b.subarray(0, Math.min(b.length, 64)));
    return header.includes("webm") ? "webm" : "mkv";
  }
  if (ascii(b, 0, "fLaC")) return "flac";
  if (ascii(b, 0, "caff")) return "caf";
  if (ascii(b, 0, "#!AMR")) return "amr";
  if (ascii(b, 0, "FORM") && (ascii(b, 8, "AIFF") || ascii(b, 8, "AIFC"))) return "aiff";
  // An ID3v2 tag: version 2 to 4, then four size bytes that each stay under 0x80.
  if (ascii(b, 0, "ID3") && b.length >= 10 && b[3] >= 2 && b[3] <= 4 && b[4] === 0 && b.subarray(6, 10).every((x) => x < 0x80)) {
    return "mp3";
  }
  if (startsWith(b, [0x49, 0x49, 0x2a, 0x00]) || startsWith(b, [0x4d, 0x4d, 0x00, 0x2a])) return "tiff";
  if (
    ascii(b, 0, "BM") &&
    b.length >= 18 &&
    [12, 40, 52, 56, 64, 108, 124].includes(b[14]) &&
    b[15] === 0 && b[16] === 0 && b[17] === 0
  ) {
    return "bmp";
  }
  if (startsWith(b, [0x50, 0x4b, 0x03, 0x04])) return "zip";
  if (startsWith(b, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return "ole";
  if (hasPdfHeader(b)) return "pdf";
  return mpegAudio(b);
}

/**
 * The content type of a sniffed format, or null for a format that is not a
 * picture, sound, video or PDF. `prefer` settles the containers that hold
 * either sound alone or video.
 */
export function mediaTypeOf(format: FileFormat, prefer: "audio" | "video"): string | null {
  if (format === "pdf") return PDF_TYPE;
  const either = EITHER_TYPES[format];
  if (either) return prefer === "audio" ? either[0] : either[1];
  return IMAGE_TYPES[format] ?? AUDIO_ONLY_TYPES[format] ?? VIDEO_ONLY_TYPES[format] ?? null;
}

function extensionOf(name: string): string {
  const last = name.split(/[\\/]/).pop() ?? "";
  const dot = last.lastIndexOf(".");
  return dot > 0 ? last.slice(dot + 1).toLowerCase() : "";
}

// ─────────────────────────────────────────────────────────────────────────
// What a stored file is served as
// ─────────────────────────────────────────────────────────────────────────

const AUDIO_EXTENSIONS = new Set(["m4a", "mp3", "wav", "ogg", "oga", "opus", "aac", "weba", "flac", "amr"]);

/** Stored types written by older clients, and the type they stand for. */
const TYPE_ALIASES: Record<string, string> = {
  "audio/x-m4a": "audio/mp4",
  "audio/m4a": "audio/mp4",
  "audio/x-wav": "audio/wav",
  "audio/wave": "audio/wav",
  "audio/vnd.wave": "audio/wav",
  "audio/mp3": "audio/mpeg",
  "audio/opus": "audio/ogg",
  "audio/x-aac": "audio/aac",
  "audio/x-flac": "audio/flac",
  "audio/x-aiff": "audio/aiff",
  "video/x-m4v": "video/mp4",
};

const EXTENSION_MEDIA_TYPES: Record<string, string> = {
  ogg: "audio/ogg",
  oga: "audio/ogg",
  opus: "audio/ogg",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  wav: "audio/wav",
  mp4: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
};

/**
 * The content type a stored file is served with, and whether a browser may
 * show it in place.
 *
 * The type comes from the file's first bytes. Sound and video in a format with
 * no fixed first bytes keep a stored sound or video type; a picture or a PDF
 * always shows its own first bytes, so a stored "image/…" or PDF type the
 * content does not back is not passed on. Everything else is sent as a plain
 * download.
 */
export function servedFileType(input: {
  /** The file's first bytes; null or empty when they could not be read. */
  start: Uint8Array | null | undefined;
  /** The type recorded in storage (what an uploader once stated, for older files). */
  storedType: string | null | undefined;
  /** The file's name or key, for its extension. */
  name: string;
}): { contentType: string; inPlace: boolean } {
  const download = { contentType: DOWNLOAD_ONLY_TYPE, inPlace: false };
  const rawStored = (input.storedType ?? "").split(";")[0].trim().toLowerCase();
  const stored = TYPE_ALIASES[rawStored] ?? rawStored;
  const extension = extensionOf(input.name);
  const soundHint = stored.startsWith("audio/") || (!stored.startsWith("video/") && AUDIO_EXTENSIONS.has(extension));

  const format = input.start && input.start.length > 0 ? sniffFile(input.start) : null;
  if (format) {
    const contentType = mediaTypeOf(format, format === "ogg" || soundHint ? "audio" : "video");
    return contentType ? { contentType, inPlace: true } : download;
  }

  const isMedia = (type: string) =>
    (type.startsWith("audio/") || type.startsWith("video/")) && SHOWN_IN_PLACE_TYPES.has(type);
  if (isMedia(stored)) return { contentType: stored, inPlace: true };
  const byExtension = EXTENSION_MEDIA_TYPES[extension];
  if (byExtension && (stored === "" || stored === DOWNLOAD_ONLY_TYPE || stored === "binary/octet-stream")) {
    return { contentType: byExtension, inPlace: true };
  }
  return download;
}

// ─────────────────────────────────────────────────────────────────────────
// How large an upload may be
// ─────────────────────────────────────────────────────────────────────────

export type UploadSizeKind = "photo" | "audio" | "document";

/** Defaults, in megabytes. Each has a server setting of its own. */
export const UPLOAD_MAX_DEFAULT_MB: Record<UploadSizeKind, number> = {
  /** A photo for a chart, a conversation or a profile. */
  photo: 25,
  /** A voice note, or the audio of a video call. */
  audio: 100,
  /** A scanned document for a chart, or a file attached to a staff conversation. */
  document: 50,
};

const SIZE_SETTING: Record<UploadSizeKind, string> = {
  photo: "UPLOAD_MAX_PHOTO_MB",
  audio: "UPLOAD_MAX_AUDIO_MB",
  document: "UPLOAD_MAX_DOCUMENT_MB",
};

/** The largest file of this kind the server accepts, in bytes. */
export function uploadMaxBytes(kind: UploadSizeKind): number {
  const configured =
    kind === "photo"
      ? process.env.UPLOAD_MAX_PHOTO_MB
      : kind === "audio"
        ? process.env.UPLOAD_MAX_AUDIO_MB
        : process.env.UPLOAD_MAX_DOCUMENT_MB;
  return Math.floor(positiveNumber(configured, UPLOAD_MAX_DEFAULT_MB[kind]) * MB);
}

function megabytes(bytes: number): string {
  const mb = bytes / MB;
  return `${Number.isInteger(mb) ? mb : mb.toFixed(1)} MB`;
}

/** How large one upload may be, and the sentence a client gets for a larger one. */
export interface UploadLimit {
  maxBytes: number;
  tooLargeMessage: string;
}

/** The limit for a file of this kind, from the server's settings. */
export function uploadLimit(kind: UploadSizeKind): UploadLimit {
  const maxBytes = uploadMaxBytes(kind);
  return {
    maxBytes,
    tooLargeMessage:
      `The file is larger than ${megabytes(maxBytes)}, the most this server accepts here. ` +
      `An administrator can change the limit (${SIZE_SETTING[kind]}).`,
  };
}

/** Room for the form's other fields and its separators, on top of the file. */
const FORM_OVERHEAD_BYTES = 1 * MB;

/**
 * After a request turns out too large, this much more of it is read and
 * dropped so the sender gets the answer instead of a broken connection.
 * Past it the connection is simply closed.
 */
const DROP_AT_MOST_BYTES = 1024 * MB;

/** The status for an upload over its limit. */
export const UPLOAD_TOO_LARGE_STATUS = 413;

export type UploadBody =
  | { ok: true; body: Response }
  | { ok: false; status: typeof UPLOAD_TOO_LARGE_STATUS; message: string };

/**
 * The request body of an upload, read up to the limit's `maxBytes` (plus room
 * for the form's other fields) and no further.
 *
 * A request that states a larger size is refused before any of it is read; one
 * that states none is refused as soon as it passes the limit. Nothing over the
 * limit is kept in memory. On success `body` is a Response to call
 * `.formData()` on (upload routes keep that literal call: the proxy and demo
 * tests find upload routes by it).
 */
export async function uploadBody(request: Request, limit: UploadLimit): Promise<UploadBody> {
  const bodyLimit = limit.maxBytes + FORM_OVERHEAD_BYTES;
  const tooLarge: UploadBody = {
    ok: false,
    status: UPLOAD_TOO_LARGE_STATUS,
    message: limit.tooLargeMessage,
  };
  const contentType = request.headers.get("content-type") ?? "";

  const statedRaw = request.headers.get("content-length");
  const stated = statedRaw !== null && statedRaw.trim() !== "" ? Number(statedRaw) : NaN;
  if (Number.isFinite(stated) && stated > bodyLimit) {
    if (stated <= bodyLimit + DROP_AT_MOST_BYTES) await dropRest(request.body?.getReader(), stated);
    return tooLarge;
  }
  if (!request.body) {
    return { ok: true, body: new Response(null, { headers: { "content-type": contentType } }) };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > bodyLimit) {
      chunks.length = 0;
      await dropRest(reader, DROP_AT_MOST_BYTES);
      return tooLarge;
    }
    chunks.push(value);
  }
  const whole = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    whole.set(chunk, offset);
    offset += chunk.length;
  }
  return {
    ok: true,
    body: new Response(whole as Uint8Array<ArrayBuffer>, { headers: { "content-type": contentType } }),
  };
}

/** Read and drop up to `atMost` more bytes, then let go of the stream. */
async function dropRest(
  reader: ReadableStreamDefaultReader<Uint8Array> | undefined,
  atMost: number,
): Promise<void> {
  if (!reader) return;
  try {
    let dropped = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      dropped += value.length;
      if (dropped > atMost) break;
    }
    await reader.cancel();
  } catch {
    // The sender went away: nothing left to answer.
  }
}

// ─────────────────────────────────────────────────────────────────────────
// What an upload may hold
// ─────────────────────────────────────────────────────────────────────────

export type FileFamily = "image" | "pdf" | "audio" | "video" | "office" | "text";

function familyOf(format: FileFormat, prefer: "audio" | "video"): FileFamily | null {
  if (format === "pdf") return "pdf";
  if (IMAGE_TYPES[format]) return "image";
  if (AUDIO_ONLY_TYPES[format]) return "audio";
  if (VIDEO_ONLY_TYPES[format]) return "video";
  if (EITHER_TYPES[format]) return prefer;
  return null;
}

/** True when these bytes read as plain text: no zero byte, no control characters. */
export function looksLikeText(start: Uint8Array): boolean {
  // UTF-16 text (with its byte-order mark) is full of zero bytes by design.
  if (startsWith(start, [0xff, 0xfe]) || startsWith(start, [0xfe, 0xff])) return true;
  for (const byte of start) {
    if (byte === 0x09 || byte === 0x0a || byte === 0x0c || byte === 0x0d) continue;
    if (byte < 0x20 || byte === 0x7f) return false;
  }
  return true;
}

/** Office documents staff attach to a conversation: extension, container, stored type. */
const OFFICE_TYPES: Record<string, { container: "zip" | "ole"; type: string }> = {
  docx: {
    container: "zip",
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  },
  xlsx: {
    container: "zip",
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  },
  doc: { container: "ole", type: "application/msword" },
  xls: { container: "ole", type: "application/vnd.ms-excel" },
};

const TEXT_TYPES: Record<string, string> = {
  txt: "text/plain; charset=utf-8",
  csv: "text/csv; charset=utf-8",
};

const FAMILY_WORDS: Record<FileFamily, string> = {
  image: "a photo (JPEG, PNG, GIF, WebP or HEIC)",
  pdf: "a PDF",
  audio: "an audio recording",
  video: "a video (MP4, MOV or WebM)",
  office: "a Word or Excel file",
  text: "a text or CSV file",
};

/** What the upload routes take. A route names one of these; none takes "anything". */
export const UPLOAD_TAKES = {
  /** A photo for a patient chat, a staff conversation, a profile, an announcement. */
  photo: ["image"],
  /** A chart file, a licence, a mission sheet: a photo or a scan. */
  photoOrPdf: ["image", "pdf"],
  /** A voice note or the audio of a call. */
  audio: ["audio"],
  /** A file attached to a staff conversation: the kinds its Attach button offers. */
  document: ["pdf", "office", "text"],
  /** A feedback attachment. */
  photoOrVideo: ["image", "video"],
} as const satisfies Record<string, readonly FileFamily[]>;

function listWords(takes: readonly FileFamily[]): string {
  const words = takes.map((family) => FAMILY_WORDS[family]);
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} or ${words[words.length - 1]}`;
}

export type CheckedUpload =
  | { ok: true; contentType: string; family: FileFamily }
  | { ok: false; status: 400; message: string };

/** The part of a browser `File` the check reads (a test can pass a plain object). */
export interface UploadedFile {
  name: string;
  type: string;
  size: number;
  slice(start: number, end: number): { arrayBuffer(): Promise<ArrayBuffer> };
}

/**
 * Check an uploaded file against the kinds the route takes.
 *
 * The answer's `contentType` comes from the file's first bytes and is what the
 * route stores. What the client stated counts only where the bytes leave a
 * choice (an MP4 or WebM container on a route that takes both sound and
 * video). A file whose content is none of `takes` is refused, whatever its
 * name and stated type say.
 */
export async function checkUploadedFile(
  file: UploadedFile,
  takes: readonly FileFamily[],
): Promise<CheckedUpload> {
  const refused: CheckedUpload = {
    ok: false,
    status: 400,
    message: `This file can't be stored here: its content is not ${listWords(takes)}.`,
  };
  if (file.size === 0) return { ok: false, status: 400, message: "The file is empty." };

  const start = new Uint8Array(await file.slice(0, FILE_START_BYTES).arrayBuffer());
  const format = sniffFile(start);
  const stated = (file.type || "").toLowerCase();
  const prefer: "audio" | "video" =
    takes.includes("audio") && !takes.includes("video")
      ? "audio"
      : takes.includes("video") && !takes.includes("audio")
        ? "video"
        : stated.startsWith("audio/")
          ? "audio"
          : "video";

  if (format) {
    const family = familyOf(format, prefer);
    const contentType = mediaTypeOf(format, prefer);
    if (family && contentType) {
      return takes.includes(family) ? { ok: true, contentType, family } : refused;
    }
    // A zip or an old Office container: only a document with a matching name.
    const office = OFFICE_TYPES[extensionOf(file.name)];
    if (takes.includes("office") && office && office.container === format) {
      return { ok: true, contentType: office.type, family: "office" };
    }
    return refused;
  }

  const text = TEXT_TYPES[extensionOf(file.name)];
  if (takes.includes("text") && text && looksLikeText(start)) {
    return { ok: true, contentType: text, family: "text" };
  }
  return refused;
}
