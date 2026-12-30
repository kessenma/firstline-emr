// apps/mobile/src/utils/admin/medicalLicenseAnswer.ts
//
// The licences in an answer of GET /api/admin/get-medical-license, as the admin's licence
// viewer shows them. The route answers
// `{ licenses: [{ specialty, signedUrl, uploadedAt, mimeType }], userId, userName, accountType }`
// (signed addresses last 30 minutes). Same reading as the web's lib/admin/medicalLicenseAnswer.ts.
// Pure; tested in __tests__/medicalLicenseAnswer.test.ts.

import type { ViewerMediaItem } from '../../components/ui/FullScreenMediaViewer';

export interface AdminLicense {
  specialty: string;
  signedUrl: string;
  /** ISO text, or null for a licence from before upload dates were kept. */
  uploadedAt: string | null;
  mimeType: string | null;
}

export function licensesFromAnswer(data: unknown): AdminLicense[] {
  const list = (data as { licenses?: unknown } | null | undefined)?.licenses;
  if (!Array.isArray(list)) return [];
  const licenses: AdminLicense[] = [];
  for (const entry of list) {
    const license = (entry ?? {}) as Record<string, unknown>;
    if (typeof license.signedUrl !== 'string' || !license.signedUrl) continue;
    const uploaded = typeof license.uploadedAt === 'string' ? new Date(license.uploadedAt) : null;
    licenses.push({
      specialty: typeof license.specialty === 'string' && license.specialty ? license.specialty : 'General',
      signedUrl: license.signedUrl,
      uploadedAt: uploaded && !Number.isNaN(uploaded.getTime()) ? uploaded.toISOString() : null,
      mimeType: typeof license.mimeType === 'string' && license.mimeType ? license.mimeType : null,
    });
  }
  return licenses;
}

/** The file's extension from its signed address (the path before `?`), lower case. */
function extensionOf(url: string): string {
  const path = url.split('?')[0] ?? '';
  const m = /\.([a-z0-9]{1,5})$/i.exec(path);
  return m ? m[1].toLowerCase() : '';
}

/** The licences as items of the full-screen viewer: PDFs open as PDFs, pictures as images. */
export function licenseViewerItems(licenses: readonly AdminLicense[], holderName: string): ViewerMediaItem[] {
  return licenses.map((l, i) => {
    const ext = extensionOf(l.signedUrl);
    const isPdf = l.mimeType === 'application/pdf' || ext === 'pdf';
    const fileName = `${holderName.trim() || 'license'} - ${l.specialty}${isPdf ? '.pdf' : ext ? `.${ext}` : ''}`;
    const item: ViewerMediaItem = {
      id: `license-${i}`,
      uri: l.signedUrl,
      caption: l.specialty,
      fileName,
    };
    // A PDF is named as one; anything else is left to the viewer's own reading of the file.
    if (isPdf) item.type = 'pdf';
    if (l.mimeType) item.mimeType = l.mimeType;
    return item;
  });
}
