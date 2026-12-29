// apps/web/lib/admin/medicalLicenseAnswer.ts
//
// The licences in an answer of GET /api/admin/get-medical-license, as the licence modal
// (components/adminDashboard/MedicalLicenseModal.tsx) shows them. The route answers
// `{ licenses: [{ specialty, signedUrl, uploadedAt, mimeType }], userId, userName, accountType }`.

export interface LicenseView {
  specialty: string;
  signedUrl: string;
  uploadedAt?: Date;
  mimeType?: string;
}

export function licensesFromAnswer(data: unknown): LicenseView[] {
  const list = (data as { licenses?: unknown } | null | undefined)?.licenses;
  if (!Array.isArray(list)) return [];
  const licenses: LicenseView[] = [];
  for (const entry of list) {
    const license = (entry ?? {}) as Record<string, unknown>;
    if (typeof license.signedUrl !== "string" || !license.signedUrl) continue;
    licenses.push({
      specialty: typeof license.specialty === "string" && license.specialty ? license.specialty : "General",
      signedUrl: license.signedUrl,
      uploadedAt: license.uploadedAt ? new Date(String(license.uploadedAt)) : undefined,
      mimeType: typeof license.mimeType === "string" ? license.mimeType : undefined,
    });
  }
  return licenses;
}
