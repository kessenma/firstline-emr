// lib/fhir/import/files.ts
//
// PDFs and images from OpenEMR become patient files (Q79): the same `patient_media` rows and
// object storage as files uploaded on the chart. This module holds the rules both the import
// and the pull use (which types, how large, what the bytes really are). Pure; the object
// storage for them is fileStore.ts.
//
//   - The type is read from the file's first bytes, never from the declared content type: a
//     "PDF" that is really a web page isn't stored as a PDF.
//   - Types are the ones patient files take (packages/shared/src/media/constants.ts): PDF, JPEG,
//     PNG, WebP and GIF. iPhone photos (HEIC) are converted to JPEG first (heic.ts, Q104).
//     Anything else is skipped with a reason.
//   - The size limit is the patient-file document limit (MAX_DOCUMENT_SIZE).
//   - Between the import's preview and its apply step the bytes wait next to the job's upload
//     (`<fileKey>.files/<hash of the document id>`), so the staged plan stays small and the job's
//     usual clean-up removes them. Applying copies them to `<env>/patient-media/<patient id>/`
//     under a name made from the row id (a replayed batch overwrites its own object).

import { createHash } from "node:crypto";
import { ACCEPTED_IMAGE_TYPES, MAX_DOCUMENT_SIZE } from "@firstline/shared/media";

/** File types imported as patient files: the images patient files accept, and PDF. */
export const IMPORTED_FILE_TYPES = ["application/pdf", ...ACCEPTED_IMAGE_TYPES] as const;
export type ImportedFileType = (typeof IMPORTED_FILE_TYPES)[number];

/** Largest file imported (the patient-file document limit). */
export const IMPORTED_FILE_MAX_BYTES = MAX_DOCUMENT_SIZE;

/** `patient_media.source` of imported files (PATIENT_MEDIA_SOURCE.IMPORT in the schema). */
export const IMPORTED_FILE_SOURCE = "import";

/** Report row (JobReport.byType key) for patient files; their links use "DocumentReference". */
export const FILE_REPORT_TYPE = "PatientFile";

const EXTENSIONS: Record<ImportedFileType, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

function startsWith(bytes: Uint8Array, prefix: number[], at = 0): boolean {
  if (bytes.length < at + prefix.length) return false;
  return prefix.every((b, i) => bytes[at + i] === b);
}

const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

/** The file's real type from its first bytes, or null when it isn't one patient files take. */
export function sniffFileType(bytes: Uint8Array): ImportedFileType | null {
  if (startsWith(bytes, ascii("%PDF-"))) return "application/pdf";
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(bytes, ascii("RIFF")) && startsWith(bytes, ascii("WEBP"), 8)) return "image/webp";
  if (startsWith(bytes, ascii("GIF87a")) || startsWith(bytes, ascii("GIF89a"))) return "image/gif";
  return null;
}

/**
 * Whether a document's declared type may be a patient file, so it is worth reading: PDFs and
 * images, and the vague types servers use when they don't know (octet-stream, none). The bytes
 * decide in the end (sniffFileType).
 */
export function mayBeFile(contentType: string | null | undefined): boolean {
  const t = (contentType ?? "").split(";")[0].trim().toLowerCase();
  if (!t || t === "application/octet-stream" || t === "binary/octet-stream") return true;
  return t === "application/pdf" || t.startsWith("image/");
}

/** Object key of an imported file: the patient's media folder, named after the row id. */
export function patientFileKey(env: string, patientId: string, rowId: string, type: ImportedFileType): string {
  return `${env}/patient-media/${patientId}/openemr-${rowId}.${EXTENSIONS[type]}`;
}

/** Where a file waits between the preview and the apply step (under the job's upload). */
export function stagedFileKey(fileKey: string, externalId: string): string {
  const hash = createHash("sha256").update(externalId).digest("hex").slice(0, 32);
  return `${fileKey}.files/${hash}`;
}

/**
 * Status a pull leaves on an attachment it didn't put inline (FHIR extension, content-free), so
 * the import can say why: too large, or OpenEMR wouldn't hand it over.
 */
export const PULL_FILE_STATUS_URL = "urn:firstline:pull-file-status";
export type PullFileStatus = "too_large" | "not_read";
