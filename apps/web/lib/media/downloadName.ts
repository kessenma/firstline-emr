// apps/web/lib/media/downloadName.ts
//
// The file name a Download link saves under. Stored files often carry a display
// name without an extension (a mission sheet called "Zz made-up mission sheet"),
// and a file saved without one won't open from the downloads folder. When the
// content type is known (PDF and common images), the matching extension is
// added unless the name already ends with one.

const EXTENSIONS: Record<string, string[]> = {
  "application/pdf": ["pdf"],
  "image/jpeg": ["jpg", "jpeg", "jfif"],
  "image/jpg": ["jpg", "jpeg"],
  "image/pjpeg": ["jpg", "jpeg"],
  "image/png": ["png"],
  "image/gif": ["gif"],
  "image/webp": ["webp"],
  "image/heic": ["heic"],
  "image/heif": ["heif", "heic"],
  "image/avif": ["avif"],
  "image/bmp": ["bmp"],
  "image/tiff": ["tif", "tiff"],
  "image/svg+xml": ["svg"],
};

/** Content type for a known extension ("pdf" -> "application/pdf"), else null. */
function contentTypeForExtension(ext: string): string | null {
  const e = ext.toLowerCase();
  if (e === "jpg" || e === "jpeg" || e === "jfif") return "image/jpeg";
  if (e === "tif" || e === "tiff") return "image/tiff";
  if (e === "heif") return "image/heif";
  const hit = Object.entries(EXTENSIONS).find(([, exts]) => exts[0] === e);
  return hit ? hit[0] : null;
}

function lastExtension(pathOrName: string): string | null {
  const clean = pathOrName.split("?")[0].split("#")[0];
  const last = clean.split("/").pop() ?? "";
  const m = /\.([A-Za-z0-9+]{1,5})$/.exec(last);
  return m ? m[1] : null;
}

export interface DownloadNameInput {
  /** The name shown to the user. */
  name: string;
  /** MIME type when known ("application/pdf", "image/png; charset=binary"). */
  mimeType?: string | null;
  /** The viewer's resolved kind; "pdf" stands in for a missing PDF MIME type. */
  mediaType?: string | null;
  /** The file's address or storage key; its extension is used when nothing else says. */
  url?: string | null;
}

/**
 * `name`, plus the extension of its content type when it has none of that
 * type's extensions. Unknown content types leave the name unchanged.
 */
export function downloadFileName({ name, mimeType, mediaType, url }: DownloadNameInput): string {
  const base = name.trim() || "file";

  let type = (mimeType ?? "").split(";")[0].trim().toLowerCase();
  if (!EXTENSIONS[type]) type = "";
  if (!type) {
    // Without a MIME type, a name that already ends in a known extension is kept as is.
    const own = lastExtension(base);
    if (own && contentTypeForExtension(own)) return base;
    if (mediaType === "pdf") type = "application/pdf";
    else if (url) {
      const ext = lastExtension(url);
      type = (ext && contentTypeForExtension(ext)) || "";
    }
  }
  const exts = EXTENSIONS[type];
  if (!exts) return base;

  const current = lastExtension(base);
  if (current && exts.includes(current.toLowerCase())) return base;
  return `${base}.${exts[0]}`;
}
