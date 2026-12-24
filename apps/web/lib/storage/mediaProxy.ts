// apps/web/lib/storage/mediaProxy.ts
//
// Helper for GET /api/media/get-signed-url, which signs a stored file's
// address or streams the file from the app's own origin (the chart's PDF viewer
// frames it). The streamed answer itself is built in fileResponse.ts.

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
