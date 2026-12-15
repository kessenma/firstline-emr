// apps/web/lib/publicFiles.ts
// Which request paths are files from public/ (and the app's icon images), so
// proxy.ts can serve them without a session. Edge-safe: no imports.
//
// Pages need a session unless they are real static files. A path counts as a
// static file only when its last part has one of the extensions below AND it
// sits where such files live: at the top level (favicon.ico, icon.png, the
// font file, workers) or under /assets/. No page lives in either place.

/** Kinds of files public/ serves. Add one here when public/ gets a new kind. */
export const STATIC_FILE_EXTENSIONS: ReadonlySet<string> = new Set([
  "png",
  "jpg",
  "jpeg",
  "gif",
  "svg",
  "webp",
  "ico",
  "css",
  "js",
  "mjs",
  "map",
  "woff",
  "woff2",
  "ttf",
  "wasm",
  "m4a",
]);

/** Files outside the rule above that must load without a session. */
const EXACT_PUBLIC_FILES: ReadonlySet<string> = new Set([
  // iOS reads it to open firstline links in the app.
  "/.well-known/apple-app-site-association",
]);

/** Folders under public/ whose files load without a session. */
const PUBLIC_FILE_FOLDERS = ["assets"];

export function isPublicStaticFile(pathname: string): boolean {
  if (EXACT_PUBLIC_FILES.has(pathname)) return true;
  // File names in public/ are plain; anything encoded is not one of them.
  if (pathname.includes("%") || pathname.includes("\\")) return false;

  const parts = pathname.split("/").slice(1);
  if (parts.length === 0 || parts.some((p) => p === "" || p.startsWith("."))) {
    return false;
  }

  const fileName = parts[parts.length - 1];
  const dot = fileName.lastIndexOf(".");
  if (dot <= 0) return false;
  const extension = fileName.slice(dot + 1).toLowerCase();
  if (!STATIC_FILE_EXTENSIONS.has(extension)) return false;

  return parts.length === 1 || PUBLIC_FILE_FOLDERS.includes(parts[0]);
}
