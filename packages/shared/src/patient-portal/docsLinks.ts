// packages/shared/src/patient-portal/docsLinks.ts
//
// Every docs address the app shows for the patient portal (docs/features/patient-portal/docs.md
// → In-app help links). apps/web/lib/portal/docsLinks.test.ts (Phase 2 on) checks that each
// linked page and anchor exists under apps/docs/content/docs/.

export const PORTAL_DOCS_BASE = "https://docs.firstline.care";

/** Paths under PORTAL_DOCS_BASE. */
export const PORTAL_DOCS_LINKS = {
  adminPage: "/admin/patient-portal/",
  countryRules: "/admin/patient-portal/#check-your-countrys-rules",
  patientHelp: "/patients/portal/",
  staffPage: "/clinicians/portal-patients/",
} as const;

export type PortalDocsLink = keyof typeof PORTAL_DOCS_LINKS;

/** The full address of one docs link. */
export function portalDocsUrl(link: PortalDocsLink): string {
  return PORTAL_DOCS_BASE + PORTAL_DOCS_LINKS[link];
}
