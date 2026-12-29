// apps/mobile/src/utils/demoAdminSections.ts
//
// Admin dashboard sections a demo server doesn't allow (demo plan, "Admin and user
// experience"). The section still shows in the list, so a visitor sees that it exists; it
// opens with a short "Not available in the demo" note instead of a form that would fail.
//
// This is not the rule itself. The server decides what is blocked and answers 403 for it
// (docs/features/demo-mode-contract.md, section 3); a section missing here still shows the
// server's message when used. Ids are the `id`s of ADMIN_SECTIONS in
// components/admin/AdminDashboardView.tsx; a test checks each one exists there.

export const DEMO_BLOCKED_ADMIN_SECTIONS: readonly string[] = [
  // Makes accounts with passwords and sends email.
  'createUser',
  // Would lock other visitors out until the next reset.
  'addAdmin',
  // Sends password reset links and emails.
  'pwReset',
  // Holds the staff bot's settings and tokens.
  'staffBot',
  // Operate the server.
  'analytics',
  'powerSyncService',
  // Restore replaces the database.
  'databaseBackup',
  // Passkeys and two-step sign-in are off on a demo.
  'verifyAuthMigration',
];

// Beta features is not in the list, as on the web: the section opens on a demo and shows what is
// on, with each switch locked (a switch would change the demo for every visitor at once). The
// view locks it (BetaFeaturesView's `demo`), and the server refuses the write whatever the app does.

export function isAdminSectionBlockedInDemo(sectionId: string): boolean {
  return DEMO_BLOCKED_ADMIN_SECTIONS.includes(sectionId);
}
