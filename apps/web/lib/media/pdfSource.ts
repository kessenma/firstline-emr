// apps/web/lib/media/pdfSource.ts
//
// Where the web PDF viewer loads a file from. Stored files are loaded through
// the app's own proxy route, so the browser shows them from Firstline's origin.

const PROXY_PATH = "/api/media/get-signed-url";

/**
 * The address the PDF viewer frames for `src`.
 *
 * - Local previews (`blob:`, `data:`) and same-origin paths are used as given.
 * - Anything else (a signed object storage URL, a storage key) goes through
 *   `/api/media/get-signed-url?proxy=true`. The URL's query string (the
 *   signature) is dropped: the route signs in with the user's session instead.
 */
export function pdfViewerSource(src: string, origin?: string): string {
  if (!src) return src;
  if (/^(blob|data):/i.test(src)) return src;
  if (src.startsWith(PROXY_PATH)) return src;
  if (src.startsWith("/") && !src.startsWith("//")) return src;

  if (/^https?:\/\//i.test(src)) {
    const url = new URL(src);
    if (origin && url.origin === origin) return src;
    url.search = "";
    url.hash = "";
    return proxied(url.toString());
  }

  // A bare storage key ("prod/patient-media/…/scan.pdf").
  return proxied(src);
}

function proxied(filePath: string): string {
  return `${PROXY_PATH}?filePath=${encodeURIComponent(filePath)}&proxy=true`;
}

/** True when `src` is a stored file loaded through the proxy route. */
export function isProxiedPdfSource(viewerSrc: string): boolean {
  return viewerSrc.startsWith(`${PROXY_PATH}?`);
}
