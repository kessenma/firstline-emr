// apps/mobile/src/utils/adminSections.ts
//
// The phone's admin section list, built from the shared one (@firstline/shared/admin
// ADMIN_SECTIONS and PHONE_ONLY_ADMIN_SECTIONS; docs/features/admin-parity, M0). Titles,
// subtitles and categories come from there, so the phone and the web read the same words.
// The phone keeps its own order (the web's order and category headings come with M7), and
// components/admin/sectionComponents.tsx holds the icon and view of each.
//
// A new phone section: set its `onPhone` to 'section' in the shared list, add its id here,
// and add its view to sectionComponents.tsx. adminSections.test.ts checks the three agree.
// Pure (no React Native imports).

import {
  ADMIN_SECTIONS,
  PHONE_ONLY_ADMIN_SECTIONS,
  type AdminSectionCategory,
  type AdminSectionId,
} from '@firstline/shared/admin';

/** The phone's sections, in the order the list shows them. */
export const PHONE_ADMIN_SECTION_ORDER = [
  'createUser',
  'newSignups',
  'existing',
  'denied',
  'profileUpdateRequests',
  'addAdmin',
  'pwReset',
  'userLogs',
  'notifications',
  'staffBot',
  'missions',
  'missionJoinRequests',
  'medOrder',
  'careTeamConflicts',
  'chartAccessRecord',
  'statistics',
  'clearTestData',
  // The web renders Testing on the server, only where test accounts are switched on, so it is
  // not one of the web's own sections; the dashboard lists it only where the server answers it.
  'testing',
  'patientIntake',
  'imageStorage',
  'patientMedia',
  'analytics',
  'translationService',
  'organizationProfile',
  'privacySettings',
  'appearance',
  'legalDocuments',
  'betaFeatures',
  'userFeedback',
  'serverSetup',
  'powerSyncService',
  'phoneBuilds',
  'databaseBackup',
  'dataExchange',
  'verifyAuthMigration',
] as const;

export type PhoneAdminSectionId = (typeof PHONE_ADMIN_SECTION_ORDER)[number];

export interface PhoneAdminSection {
  /** The phone's id (the shared list's `appId`). */
  id: PhoneAdminSectionId;
  /** The web's id, for links to the web admin; none for phone-only sections. */
  webId: AdminSectionId | null;
  title: string;
  subtitle?: string;
  category: AdminSectionCategory;
}

function fromShared(id: PhoneAdminSectionId): PhoneAdminSection | null {
  const shared = ADMIN_SECTIONS.find(s => s.appId === id);
  if (shared) {
    return {
      id,
      webId: shared.id,
      title: shared.title,
      subtitle: shared.subtitle,
      category: shared.category,
    };
  }
  const phoneOnly = PHONE_ONLY_ADMIN_SECTIONS.find(s => s.appId === id);
  if (phoneOnly) {
    return {
      id,
      webId: null,
      title: phoneOnly.title,
      subtitle: phoneOnly.subtitle,
      category: phoneOnly.category,
    };
  }
  return null;
}

/** Every phone section with its shared words, in the phone's order. */
export const PHONE_ADMIN_SECTIONS: readonly PhoneAdminSection[] = PHONE_ADMIN_SECTION_ORDER.map(
  fromShared,
).filter((s): s is PhoneAdminSection => s !== null);

/** The phone section with this id, or null. */
export function phoneAdminSection(id: string): PhoneAdminSection | null {
  return PHONE_ADMIN_SECTIONS.find(s => s.id === id) ?? null;
}

/**
 * Whether the dashboard lists a section on this server. Testing is listed only where the
 * server has test accounts switched on (it answers their overview), as the web shows it.
 */
export function phoneSectionShown(id: string, server: { testAccountsOn: boolean }): boolean {
  return id !== 'testing' || server.testAccountsOn;
}

/** The help modal's list of sections: one line per phone section, title and subtitle. */
export function adminHelpLines(
  sections: readonly Pick<PhoneAdminSection, 'title' | 'subtitle'>[] = PHONE_ADMIN_SECTIONS,
): string[] {
  return sections.map(s => (s.subtitle ? `• ${s.title} - ${s.subtitle}` : `• ${s.title}`));
}
