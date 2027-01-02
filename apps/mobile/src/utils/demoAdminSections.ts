// apps/mobile/src/utils/demoAdminSections.ts
//
// Admin dashboard sections a demo server doesn't allow (demo plan, "Admin and user
// experience"). The section still shows in the list, so a visitor sees that it exists; it
// opens with what the section does and a short "Not available in the demo" note instead of
// a form that would fail.
//
// The ids and descriptions are the web's, from one list in @firstline/shared/admin
// (demoSections.ts; docs/features/admin-parity D4), mapped to the phone's ids through the
// shared list's `appId`. This is not the rule itself: the server decides what is blocked and
// answers 403 for it (docs/features/demo-mode-contract.md, section 3); a section missing
// here still shows the server's message when used.

import { ADMIN_SECTIONS, demoAdminSectionDescription } from '@firstline/shared/admin';

/** Phone ids of the sections a demo shows without running. */
export const DEMO_BLOCKED_ADMIN_SECTIONS: readonly string[] = ADMIN_SECTIONS.filter(
  s => demoAdminSectionDescription(s.id) !== null,
).map(s => s.appId);

// Beta features is not in the list, as on the web: the section opens on a demo and shows what is
// on, with each switch locked (a switch would change the demo for every visitor at once). The
// view locks it (BetaFeaturesView's `demo`), and the server refuses the write whatever the app does.

export function isAdminSectionBlockedInDemo(sectionId: string): boolean {
  return DEMO_BLOCKED_ADMIN_SECTIONS.includes(sectionId);
}

/** What a blocked section does (the web's words), or null when the demo runs it. */
export function demoAdminSectionNote(sectionId: string): string | null {
  const section = ADMIN_SECTIONS.find(s => s.appId === sectionId);
  return section ? demoAdminSectionDescription(section.id) : null;
}
