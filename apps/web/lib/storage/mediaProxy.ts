// apps/web/lib/storage/mediaProxy.ts
//
// Helper for GET /api/media/get-signed-url, which links to a stored file or
// streams it from the app's own origin (the chart's PDF viewer frames it). The
// streamed answer itself is built in fileResponse.ts.

import { FILE_LINK_PATH, keyOfFileLink } from "./fileLinks";

/**
 * Resolve a file path or full URL to an object key.
 * Handles relative paths ("prod/telegram/photos/..."), full storage URLs
 * ("https://storage.example.com/bucket/prod/...", a signed one included: its
 * query string is ignored) and this server's own file links
 * ("https://emr.example.org/api/media/file/<ticket>/photo.jpg", expired or not:
 * the caller checks access itself). A file link whose signature doesn't hold throws.
 */
export function resolveS3Key(filePath: string, bucketName?: string): string {
  if (filePath.startsWith(`${FILE_LINK_PATH}/`)) return keyFromFileLink(filePath);
  if (!/^https?:\/\//i.test(filePath)) {
    return safeDecode(filePath);
  }

  const url = new URL(filePath);
  if (url.pathname.startsWith(`${FILE_LINK_PATH}/`)) return keyFromFileLink(filePath);
  const pathname = safeDecode(url.pathname.substring(1));

  if (bucketName && pathname.startsWith(`${bucketName}/`)) {
    return pathname.substring(bucketName.length + 1);
  }

  return pathname;
}

function keyFromFileLink(link: string): string {
  const key = keyOfFileLink(link);
  if (!key) throw new Error("Not a file link of this server");
  return key;
}

/** Keys arrive already decoded once by URLSearchParams; a stray "%" must not throw. */
function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
