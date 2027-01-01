// packages/shared/src/admin/missionWords.ts
//
// The admin dashboard's category and sections about missions, in the organisation's word for
// "mission" (programs D2: Mission, Program, Project, Deployment, Service). A demo visitor who
// answered "Telehealth" reads Programs (org-modules D14: their profile's `missionWord` is
// narrowed like the modules). With the default word every label is exactly as before.

import { MISSION_WORDS, missionWordOr, type MissionWordKey } from '../org/workStyle';
import { ADMIN_CATEGORY_LABELS, type AdminSectionCategory, type AdminSectionId } from './constants';

type Forms = { one: string; other: string };

/** The sections whose title and subtitle name missions, worded with the organisation's word. */
const MISSION_SECTION_WORDS: Partial<Record<AdminSectionId, (w: Forms) => { title: string; subtitle: string }>> = {
  'missions-management': (w) => ({ title: `${w.other} Management`, subtitle: `Create and manage medical ${w.other.toLowerCase()}` }),
  'mission-join-requests': (w) => ({ title: `${w.one} Join Requests`, subtitle: `Review ${w.one.toLowerCase()} join requests` }),
};

/** A category's label: "Missions" in the organisation's word, every other as it is. */
export function adminCategoryLabel(category: AdminSectionCategory, word?: MissionWordKey | null): string {
  if (category === 'missions') return MISSION_WORDS[missionWordOr(word)].other;
  return ADMIN_CATEGORY_LABELS[category];
}

/** A section with its title and subtitle in the organisation's word; others come back as they are. */
export function adminSectionWords<T extends { id: string; title: string; subtitle?: string }>(
  section: T,
  word?: MissionWordKey | null,
): T {
  const words = MISSION_SECTION_WORDS[section.id as AdminSectionId];
  if (!words) return section;
  return { ...section, ...words(MISSION_WORDS[missionWordOr(word)]) };
}
