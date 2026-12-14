// apps/web/lib/storage/mediaProxy.ts
//
// Helpers for GET /api/media/get-signed-url?proxy=true, which streams a stored
// file from the app's own origin (the chart's PDF viewer frames it).

/**
 * Resolve a file path or full URL to an object key.
 * Handles relative paths ("prod/telegram/photos/...") and full URLs
 * ("https://storage.example.com/bucket/prod/..."), including a signed URL
 * (its query string is ignored).
 */
export function resolveS3Key(filePath: string, bucketName?: string): string {
  if (!/^https?:\/\//i.test(filePath)) {
    return safeDecode(filePath);
  }

  const url = new URL(filePath);
  const pathname = safeDecode(url.pathname.substring(1));

  if (bucketName && pathname.startsWith(`${bucketName}/`)) {
    return pathname.substring(bucketName.length + 1);
  }

  return pathname;
}

/** Keys arrive already decoded once by URLSearchParams; a stray "%" must not throw. */
function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** `inline`, so the browser shows the file instead of saving it. */
export function inlineContentDisposition(key: string): string {
  const name = key.split("/").pop() || "file";
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `inline; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

const CONTENT_TYPES: Record<string, string> = {
  ogg: "audio/ogg",
  opus: "audio/opus",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  wav: "audio/wav",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  mp4: "video/mp4",
  webm: "video/webm",
  pdf: "application/pdf",
};

/** Content type from the key's extension, for objects stored without one. */
export function contentTypeForKey(key: string): string {
  const ext = key.split(".").pop()?.toLowerCase();
  return CONTENT_TYPES[ext || ""] || "application/octet-stream";
}
