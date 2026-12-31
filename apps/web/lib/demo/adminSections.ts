// apps/web/lib/demo/adminSections.ts
//
// The admin dashboard sections a demo shows but doesn't run
// (docs/features/demo-mode-plan.md, D6): the section opens with a line on
// what it does and a "Not available in the demo" note in place of its
// controls.
//
// Which sections and parts, and the line each shows, come from
// @firstline/shared/admin (demoSections.ts), so the phone shows the same ones
// (docs/features/admin-parity, D4). This file adds the routes behind each, tied
// to the policy: adminSections.test.ts fails when a named route is not blocked
// (or the section id doesn't exist). A section left out of the list loads as
// usual; single actions inside it that the policy blocks show the server's
// message.
//
// Only the shared package is imported, which has no server code: client
// components read this file.

import {
  DEMO_ADMIN_PART_DESCRIPTIONS,
  DEMO_ADMIN_SECTION_DESCRIPTIONS,
  type DemoBlockedAdminPartKey,
  type DemoBlockedAdminSectionId,
} from "@firstline/shared/admin";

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

type Routes = Omit<DemoBlockedSection, "description">;

/** Every shared section id needs its routes here (the type says so). */
const SECTION_ROUTES: Record<DemoBlockedAdminSectionId, Routes> = {
  "create-user": {
    blockedRoutes: ["/api/admin/POST/create-user", "/api/admin-signup/send-follow-up"],
  },
  "admin-management": {
    blockedRoutes: ["/api/admin/POST/admin-mgmt-add", "/api/admin/POST/admin-mgmt-remove"],
  },
  "password-reset": {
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
    blockedRoutes: [
      "/api/admin/staff-bot",
      "/api/admin/staff-bot/actions",
      "/api/admin/staff-bot/deliveries",
    ],
  },
  "analytics-dashboard": {
    blockedRoutes: [],
    withheldBy: "app/admin/page.tsx",
  },
  "server-setup": {
    blockedRoutes: ["/api/admin/GET/server-setup", "/api/admin/GET/server-report"],
  },
  "powersync-service": {
    blockedRoutes: [
      "/api/powersync/sync-stats",
      "/api/powersync/processed-queue",
      "/api/powersync/account-switches",
    ],
  },
  "translation-service": {
    blockedRoutes: ["/api/translation/cache/stats", "/api/translation/cache/clear"],
  },
  medgemma: {
    blockedRoutes: ["/api/admin/medgemma", "/api/admin/medgemma/test-prompt", "/api/admin/medgemma/run-now"],
  },
  "database-backups": {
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
    blockedRoutes: ["/api/admin/GET/auth-migration/status"],
  },
};

/** Every shared part key needs its routes here (the type says so). */
const PART_ROUTES: Record<DemoBlockedAdminPartKey, Routes> = {
  // The phone's Push status tab (apps/mobile PushMonitorPanel); on the web the Telegram bots
  // and iPhone Push cards below replaced it.
  "notifications/push-monitoring": {
    blockedRoutes: [
      "/api/notifications/health",
      "/api/notifications/gorush-health",
      "/api/notifications/stats",
    ],
  },
  "notifications/telegram-bots": {
    blockedRoutes: ["/api/notifications/health"],
  },
  "notifications/push-gateway": {
    blockedRoutes: ["/api/admin/push-gateway", "/api/admin/push-gateway/actions"],
  },
  "notifications/push-devices": {
    blockedRoutes: [
      "/api/admin/push-devices",
      "/api/admin/push-devices/[id]",
      "/api/admin/push-devices/[id]/test",
    ],
  },
  "beta-features/clearance-setting": {
    blockedRoutes: ["/api/anesthesia/clearance-setting"],
  },
  "beta-features/drug-list": {
    blockedRoutes: ["/api/anesthesia/drug-list"],
  },
  "beta-features/templates": {
    blockedRoutes: ["/api/anesthesia/templates"],
  },
  "beta-features/leads-edit-lists": {
    blockedRoutes: ["/api/admin/POST/org-profile"],
  },
  "modules/preset": {
    blockedRoutes: ["/api/admin/POST/modules"],
  },
  "data-exchange/cli-keys": {
    blockedRoutes: ["/api/admin/data-exchange/cli-keys", "/api/admin/data-exchange/cli-keys/[id]"],
  },
};

function withDescriptions<K extends string>(
  routes: Record<K, Routes>,
  descriptions: Record<K, string>,
): Readonly<Record<string, DemoBlockedSection>> {
  const out: Record<string, DemoBlockedSection> = {};
  for (const key of Object.keys(routes) as K[]) {
    out[key] = { description: descriptions[key], ...routes[key] };
  }
  return out;
}

export const DEMO_BLOCKED_ADMIN_SECTIONS: Readonly<Record<string, DemoBlockedSection>> =
  withDescriptions(SECTION_ROUTES, DEMO_ADMIN_SECTION_DESCRIPTIONS);

/**
 * Parts of a section the demo otherwise runs, shown the same way. The key is
 * "<section id>/<part>"; the section's own screen asks for its parts by key.
 */
export const DEMO_BLOCKED_ADMIN_PARTS: Readonly<Record<string, DemoBlockedSection>> =
  withDescriptions(PART_ROUTES, DEMO_ADMIN_PART_DESCRIPTIONS);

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
