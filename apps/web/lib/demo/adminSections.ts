// apps/web/lib/demo/adminSections.ts
//
// The admin dashboard sections a demo shows but doesn't run
// (docs/features/demo-mode-plan.md, D6): the section opens with a line on
// what it does and a "Not available in the demo" note in place of its
// controls.
//
// One list for the screen, tied to the policy: every section here names the
// routes behind it that lib/demo/policy.ts blocks, and adminSections.test.ts
// fails when a named route is not blocked (or the section id doesn't exist).
// A section left out of this list loads as usual; single actions inside it
// that the policy blocks show the server's message.
//
// No imports on purpose: client components read this file.

/** Ids as in @firstline/shared/admin (AdminSectionId). */
export interface DemoBlockedSection {
  /** What the section does on an organization's server. Shown to the visitor. */
  description: string;
  /** Routes behind the section that the demo policy blocks. */
  blockedRoutes: readonly string[];
  /**
   * For a section with no route of its own: the server file that withholds
   * what the section needs on a demo. The test checks it asks isDemo().
   */
  withheldBy?: string;
}

export const DEMO_BLOCKED_ADMIN_SECTIONS: Readonly<Record<string, DemoBlockedSection>> = {
  "create-user": {
    description:
      "Create an account for a clinician or triage nurse and email them a link to finish signing up.",
    blockedRoutes: ["/api/admin/POST/create-user", "/api/admin-signup/send-follow-up"],
  },
  "admin-management": {
    description: "Give a staff member admin rights, or take them away.",
    blockedRoutes: ["/api/admin/POST/admin-mgmt-add", "/api/admin/POST/admin-mgmt-remove"],
  },
  "password-reset": {
    description:
      "Help a staff member who is locked out: make a reset link, email them one, or reset their two-factor sign-in.",
    blockedRoutes: [
      "/api/admin/GET/forgot-password/user-search",
      "/api/admin/POST/forgot-password-link",
      "/api/admin/POST/send-password-reset-email",
      "/api/admin/POST/clear-expired-password-links",
      "/api/admin/GET/two-factor",
      "/api/admin/GET/two-factor-reset-requests",
      "/api/admin/POST/reset-two-factor",
      "/api/admin/POST/two-factor-reset-requests",
      "/api/admin/POST/two-factor-reset-requests/decide",
      "/api/admin/POST/two-factor-reset-requests/code",
    ],
  },
  "staff-bot": {
    description:
      "Connect a Telegram bot that sends staff their notifications, choose how much detail it carries, and see what was delivered.",
    blockedRoutes: [
      "/api/admin/staff-bot",
      "/api/admin/staff-bot/actions",
      "/api/admin/staff-bot/deliveries",
    ],
  },
  "analytics-dashboard": {
    description: "Open the organization's usage analytics, which run as a separate service.",
    blockedRoutes: [],
    withheldBy: "app/admin/page.tsx",
  },
  "server-setup": {
    description:
      "See which server settings are in place and which features they switch on, and make a report for support.",
    blockedRoutes: [
      "/api/admin/GET/server-setup",
      "/api/admin/GET/server-report",
      "/api/admin/GET/agent-prompts",
    ],
  },
  "powersync-service": {
    description:
      "Watch offline sync for the phone app: connected devices, queued changes and failed uploads.",
    blockedRoutes: [
      "/api/powersync/sync-stats",
      "/api/powersync/pending-queue",
      "/api/powersync/processed-queue",
      "/api/powersync/account-switches",
      "/api/powersync/clear-completed-queue",
      "/api/powersync/retry-all-failed",
    ],
  },
  "translation-service": {
    description:
      "Check the translation service that translates patient messages, and clear its cache.",
    blockedRoutes: ["/api/translation/cache/stats", "/api/translation/cache/clear"],
  },
  "database-backups": {
    description:
      "Make a backup of the database, download it encrypted, and restore the server from one.",
    blockedRoutes: [
      "/api/admin/GET/backups",
      "/api/admin/GET/backups/storage-files",
      "/api/admin/POST/backups/create-server",
      "/api/admin/POST/backups/upload-encrypted",
      "/api/admin/POST/backups/upload-parts",
      "/api/admin/POST/backups/restore",
    ],
  },
  "verify-auth-migration": {
    description: "Check that staff accounts moved correctly to the separate sign-in service.",
    blockedRoutes: ["/api/admin/GET/auth-migration/status"],
  },
};

/**
 * Parts of a section the demo otherwise runs, shown the same way. The key is
 * "<section id>/<part>"; the section's own screen asks for its parts by key.
 */
export const DEMO_BLOCKED_ADMIN_PARTS: Readonly<Record<string, DemoBlockedSection>> = {
  "notifications/push-monitoring": {
    description:
      "Watch the service that delivers push notifications to phones: whether it is up, and how many it has sent.",
    blockedRoutes: [
      "/api/notifications/health",
      "/api/notifications/gorush-health",
      "/api/notifications/stats",
    ],
  },
  "notifications/push-devices": {
    description:
      "See the phones registered for push notifications, send one a test, and remove old ones.",
    blockedRoutes: [
      "/api/admin/push-devices",
      "/api/admin/push-devices/[id]",
      "/api/admin/push-devices/[id]/test",
    ],
  },
  // Beta features → Anesthesia record. The section itself shows on a demo, with the anesthesia
  // switch on and locked; these four parts of it are shown without their controls.
  "beta-features/clearance-setting": {
    description:
      "Choose which clearances a patient needs before the status can be set to cleared for surgery: triage, the anesthesia assessment, or both.",
    blockedRoutes: ["/api/anesthesia/clearance-setting"],
  },
  "beta-features/drug-list": {
    description:
      "Add, edit or switch off the drugs offered when a dose is charted. The built-in list above is the one in use here.",
    blockedRoutes: ["/api/anesthesia/drug-list"],
  },
  "beta-features/templates": {
    description:
      "Add, edit or switch off the templates a case starts from. The built-in templates above are the ones in use here.",
    blockedRoutes: ["/api/anesthesia/templates"],
  },
  // The switch that lets a mission's lead change the two lists above is a field of the
  // organization's profile, which a demo never saves: the card shows its words and its state.
  "beta-features/leads-edit-lists": {
    description: "Switch this on or off for the whole organization.",
    blockedRoutes: ["/api/admin/POST/org-profile"],
  },
  // Data exchange → Command-line keys. The list itself is blocked (no key is made on a demo), so
  // the panel shows this instead of loading it and failing with a 403.
  "data-exchange/cli-keys": {
    description:
      "Make keys that let the firstline command run exports, imports and OpenEMR work from a terminal or a scheduled job, and revoke them.",
    blockedRoutes: ["/api/admin/data-exchange/cli-keys", "/api/admin/data-exchange/cli-keys/[id]"],
  },
};

/** The note shown in place of a blocked section's controls. */
export const DEMO_SECTION_NOTE = "Not available in the demo";

export function demoBlockedPart(key: string): DemoBlockedSection | null {
  return Object.prototype.hasOwnProperty.call(DEMO_BLOCKED_ADMIN_PARTS, key)
    ? DEMO_BLOCKED_ADMIN_PARTS[key]
    : null;
}

export function demoBlockedSection(sectionId: string): DemoBlockedSection | null {
  return Object.prototype.hasOwnProperty.call(DEMO_BLOCKED_ADMIN_SECTIONS, sectionId)
    ? DEMO_BLOCKED_ADMIN_SECTIONS[sectionId]
    : null;
}
