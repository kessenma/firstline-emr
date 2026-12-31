// packages/shared/src/admin/demoSections.ts
//
// The admin sections, and parts of sections, a demo server shows but doesn't run
// (docs/features/demo-mode-plan.md, D6), with the line each shows on what it does.
// One list for both dashboards (docs/features/admin-parity, D4): the web keeps the routes
// behind each entry beside it (apps/web/lib/demo/adminSections.ts, tested against the demo
// policy), and the phone maps the ids to its own (ADMIN_SECTIONS `appId`).
//
// The server decides what is blocked and answers 403; this list only decides what a
// visitor sees instead of a form that would fail.

import type { AdminSectionId } from './constants';

/** Whole sections: what each does on an organization's server. Shown to the visitor. */
export const DEMO_ADMIN_SECTION_DESCRIPTIONS = {
  'create-user':
    'Create an account for a clinician or triage nurse and email them a link to finish signing up.',
  'admin-management': 'Give a staff member admin rights, or take them away.',
  'password-reset':
    'Help a staff member who is locked out: make a reset link, email them one, or reset their two-factor sign-in.',
  'staff-bot':
    'Connect a Telegram bot that sends staff their notifications, choose how much detail it carries, and see what was delivered.',
  'analytics-dashboard': "Open the organization's usage analytics, which run as a separate service.",
  'server-setup':
    'See which server settings are in place and which features they switch on, and make a report for support.',
  'powersync-service':
    'Watch offline sync for the phone app: service health, synced tables and recent changes.',
  'translation-service':
    'Check the translation service that translates patient messages, and clear its cache.',
  medgemma:
    'Connect MedGemma, an optional model your organization runs, choose when it suggests, and read the record of its suggestions.',
  'database-backups':
    'Make a backup of the database, download it encrypted, and restore the server from one.',
  'verify-auth-migration': 'Check that staff accounts moved correctly to the separate sign-in service.',
} as const satisfies Partial<Record<AdminSectionId, string>>;

export type DemoBlockedAdminSectionId = keyof typeof DEMO_ADMIN_SECTION_DESCRIPTIONS;

/**
 * Parts of a section the demo otherwise runs, shown the same way. The key is
 * "<section id>/<part>"; the section's own screen asks for its parts by key.
 */
export const DEMO_ADMIN_PART_DESCRIPTIONS = {
  'notifications/push-monitoring':
    'Watch the service that delivers push notifications to phones: whether it is up, and how many it has sent.',
  'notifications/telegram-bots':
    'See whether the container that runs the Telegram bots is up, and each of its parts.',
  'notifications/push-gateway':
    "Turn on iPhone push through Firstline's push gateway, see whether this server is registered, and check it or get a new key.",
  'notifications/push-devices':
    'See the phones registered for push notifications, send one a test, and remove old ones.',
  // Beta features → Anesthesia record. The section itself shows on a demo, with the anesthesia
  // switch on and locked; these four parts of it are shown without their controls.
  'beta-features/clearance-setting':
    'Choose which clearances a patient needs before the status can be set to cleared for surgery: triage, the anesthesia assessment, or both.',
  'beta-features/drug-list':
    'Add, edit or switch off the drugs offered when a dose is charted. The built-in list above is the one in use here.',
  'beta-features/templates':
    'Add, edit or switch off the templates a case starts from. The built-in templates above are the ones in use here.',
  // The switch that lets a mission's lead change the two lists above is a field of the
  // organization's profile, which a demo never saves: the card shows its words and its state.
  'beta-features/leads-edit-lists': 'Switch this on or off for the whole organization.',
  // Modules (docs/features/org-modules/README.md): the section shows on a demo with every
  // switch locked; the preset choice is shown without its controls.
  'modules/preset':
    'Pick what kind of organization this is: Surgical missions, Telehealth or Both. The preset fills in the module switches, the specialty fields in use and the work style.',
  // Data exchange → Command-line keys. The list itself is blocked (no key is made on a demo), so
  // the panel shows this instead of loading it and failing with a 403.
  'data-exchange/cli-keys':
    'Make keys that let the firstline command run exports, imports and OpenEMR work from a terminal or a scheduled job, and revoke them.',
} as const satisfies Record<`${AdminSectionId}/${string}`, string>;

export type DemoBlockedAdminPartKey = keyof typeof DEMO_ADMIN_PART_DESCRIPTIONS;

function own<T extends object>(map: T, key: string): key is Extract<keyof T, string> {
  return Object.prototype.hasOwnProperty.call(map, key);
}

/** What a blocked section does, or null when the demo runs it. */
export function demoAdminSectionDescription(sectionId: string): string | null {
  return own(DEMO_ADMIN_SECTION_DESCRIPTIONS, sectionId)
    ? DEMO_ADMIN_SECTION_DESCRIPTIONS[sectionId]
    : null;
}

/** What a blocked part does, or null when the demo runs it. */
export function demoAdminPartDescription(key: string): string | null {
  return own(DEMO_ADMIN_PART_DESCRIPTIONS, key) ? DEMO_ADMIN_PART_DESCRIPTIONS[key] : null;
}
