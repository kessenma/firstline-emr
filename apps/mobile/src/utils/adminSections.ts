// apps/mobile/src/utils/adminSections.ts
//
// The phone's admin section list, built from the shared one (@firstline/shared/admin
// ADMIN_SECTIONS and PHONE_ONLY_ADMIN_SECTIONS; docs/features/admin-parity, M0). Titles,
// subtitles and categories come from there, so the phone and the web read the same words.
// components/admin/sectionComponents.tsx holds the icon and view of each.
//
// Order (admin parity M7, Kyle's Q2): the web's order, under the web's category headings
// (ADMIN_CATEGORY_ORDER). The phone-only sections sit where they fit (PHONE_ONLY_PLACES):
// Edit and Call Logs after Password & 2FA Reset, Patient Media after Media Storage, and
// Testing at the end of System Tools, where the web adds its server-rendered Testing section.
//
// A new phone section: set its `onPhone` to 'section' in the shared list, add its id here in
// the web's order, and add its view to sectionComponents.tsx. adminSections.test.ts checks
// the three agree. Pure (no React Native imports).

import {
  ADMIN_CATEGORY_LABELS,
  ADMIN_CATEGORY_ORDER,
  ADMIN_SECTIONS,
  PHONE_ONLY_ADMIN_SECTIONS,
  type AdminSectionCategory,
  type AdminSectionId,
} from '@firstline/shared/admin';

/** The phone's sections, in the order the list shows them (the web's, by category). */
export const PHONE_ADMIN_SECTION_ORDER = [
  // User Management
  'createUser',
  'newSignups',
  'existing',
  'denied',
  'profileUpdateRequests',
  'addAdmin',
  'pwReset',
  'userLogs',
  // Notifications
  'notifications',
  'staffBot',
  // Clinical Operations
  'medOrder',
  'careTeamConflicts',
  'chartAccessRecord',
  // Patient Intake
  'patientIntake',
  // Organization
  'organizationProfile',
  'appearance',
  'privacySettings',
  'legalDocuments',
  'modules',
  'betaFeatures',
  // Missions
  'missions',
  'missionJoinRequests',
  // Analytics & Statistics
  'statistics',
  'analytics',
  // System Tools
  'serverSetup',
  'powerSyncService',
  'phoneBuilds',
  'translationService',
  'imageStorage',
  'patientMedia',
  'clearTestData',
  'databaseBackup',
  'dataExchange',
  'verifyAuthMigration',
  // The web renders Testing on the server, only where test accounts are switched on, so it is
  // not one of the web's own sections; the dashboard lists it only where the server answers it.
  'testing',
  // Feedback
  'userFeedback',
] as const;

export type PhoneAdminSectionId = (typeof PHONE_ADMIN_SECTION_ORDER)[number];

/**
 * Where each phone-only section sits: right after this section (same category). Testing goes
 * last in System Tools, as the web adds it.
 */
export const PHONE_ONLY_PLACES: Readonly<Record<string, PhoneAdminSectionId>> = {
  userLogs: 'pwReset',
  patientMedia: 'imageStorage',
  testing: 'verifyAuthMigration',
};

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

// ── Categories, search and the list's rows (M7) ──

/** What the dashboard needs of a section to group and search it. */
export interface GroupableSection {
  id: string;
  title: string;
  subtitle?: string;
  category: AdminSectionCategory;
}

/** The heading a category shows (the web's words). */
export function adminCategoryLabel(category: AdminSectionCategory): string {
  return ADMIN_CATEGORY_LABELS[category] ?? category;
}

/**
 * Whether a section matches the search: its title, its subtitle or its category's name
 * ("organization" finds every Organization section), ignoring case. An empty search matches all.
 */
export function adminSectionMatches(section: GroupableSection, search: string): boolean {
  const term = search.trim().toLowerCase();
  if (!term) return true;
  return (
    section.title.toLowerCase().includes(term) ||
    (section.subtitle?.toLowerCase().includes(term) ?? false) ||
    adminCategoryLabel(section.category).toLowerCase().includes(term)
  );
}

export interface AdminSectionGroup<S extends GroupableSection> {
  category: AdminSectionCategory;
  label: string;
  sections: S[];
}

/**
 * The sections under their category, in ADMIN_CATEGORY_ORDER, keeping each section's place
 * within its category. Categories with no section are left out.
 */
export function adminSectionGroups<S extends GroupableSection>(
  sections: readonly S[],
): AdminSectionGroup<S>[] {
  return ADMIN_CATEGORY_ORDER.map(category => ({
    category,
    label: adminCategoryLabel(category),
    sections: sections.filter(s => s.category === category),
  })).filter(g => g.sections.length > 0);
}

/** One row of the dashboard's list: a category heading or a section. */
export type AdminListRow<S extends GroupableSection> =
  | { type: 'heading'; key: string; category: AdminSectionCategory; label: string; first: boolean }
  | { type: 'section'; key: string; section: S };

/**
 * The dashboard's rows: each category's heading, then its sections that match the search. A
 * category with no match has no heading either. (The "Jump to a section" row and the cards
 * sit above these rows, in the list's header.)
 */
export function adminListRows<S extends GroupableSection>(
  sections: readonly S[],
  search: string,
): AdminListRow<S>[] {
  const rows: AdminListRow<S>[] = [];
  const matching = sections.filter(s => adminSectionMatches(s, search));
  adminSectionGroups(matching).forEach((group, i) => {
    rows.push({
      type: 'heading',
      key: `heading:${group.category}`,
      category: group.category,
      label: group.label,
      first: i === 0,
    });
    for (const section of group.sections) rows.push({ type: 'section', key: section.id, section });
  });
  return rows;
}

/** Where a section's row is in the list, or -1. */
export function adminRowIndex<S extends GroupableSection>(rows: readonly AdminListRow<S>[], id: string): number {
  return rows.findIndex(r => r.type === 'section' && r.section.id === id);
}
