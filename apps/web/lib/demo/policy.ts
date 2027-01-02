// Docs: https://docs.firstline.care/developers/demo-mode/
// apps/web/lib/demo/policy.ts
//
// What a demo server lets a request do, as data plus one pure function.
// It is the "Admin and user experience" table of
// docs/features/demo-mode-plan.md, route by route. Nothing here knows whether
// the server is a demo: the caller asks isDemo() first.
//
// The rules of the list:
//   - Under /api/admin, a write (anything but GET/HEAD) is BLOCKED unless a
//     rule allows it, and a read is allowed unless a rule blocks it. A new
//     admin route is therefore safe before anyone thinks of the demo.
//   - Every route under /api/admin must still have a rule here, and every
//     route that stores a file must be blocked: policy.test.ts walks
//     app/api and fails otherwise. Adding a route means adding its rule in
//     the same change.
//   - Outside /api/admin everything is allowed unless listed.
//
// The senders have their own guards (email, Telegram, push, file storage), so
// a route missed here still can't reach the outside world.

/**
 * - allow: the route runs. What it changes is real and the next reset undoes it.
 * - block: answer 403 with the body from the contract; the route never runs.
 * - simulate: answer success without running the route, so the client carries
 *   on and nothing is stored.
 */
export type DemoDecision = "allow" | "block" | "simulate";

export interface DemoRule {
  /**
   * The route as its folder is named under app/, e.g.
   * "/api/admin/GET/backups/[id]". "[x]" stands for one path segment,
   * "[...x]" for one or more, "[[...x]]" for none or more. Some admin routes live under folders literally
   * named GET and POST; those segments are part of the address.
   */
  route: string;
  /** GET and HEAD. Unset: allowed. */
  read?: DemoDecision;
  /** Every other method. Unset: blocked under /api/admin, allowed elsewhere. */
  write?: DemoDecision;
  /** Why, in a few words. For whoever edits this list; never shown. */
  why: string;
}

const WHY = {
  medgemmaHold: "A deploy's hold on MedGemma suggestions: the deploy token only, no patient data",
  clinical: "Patient and clinical data: real, the reset undoes it",
  people: "Signups, staff lists, feedback, profile requests: real, on seeded people",
  denyWaiting:
    "Denying a signup: real, for people waiting for approval. The route refuses any other account on a demo",
  feedbackText:
    "Feedback as text: real. The route refuses a request that carries a file on a demo",
  missions: "Missions, intake settings, med orders, care team: real",
  announcements: "Announcements and notices: real inside the app; push and Telegram are off at the senders",
  clearTestData: "Clear Test Data: real, the reset brings the patient back",
  accounts: "Creates accounts, sends email or handles password links",
  lockOut: "Could lock other visitors out until the reset",
  orgView: "Shown to everyone before sign-in: view only",
  monthNames:
    "Month names in date fields: shown; a change would apply to every visitor's forms, so none can be made",
  privacySettings:
    "Privacy settings: shown; a change would apply to every visitor's phone and pushes, so none can be made",
  betaFeatures:
    "Beta features: the list is shown; a switch changes the app for every visitor, so none can be moved. The seed has the anesthesia record on",
  modules:
    "Organization modules and presets: the list is shown; a switch or a preset changes the app for every visitor, so none can be moved. The demo has everything on",
  anesthesiaRecord:
    "The anesthesia record (on for every visitor): cases, entries, assessments and signing are real, the reset undoes them",
  anesthesiaRound2:
    "A mission's Anesthesia settings and requests for anesthesia: real, each in the visitor's own space; the reset undoes them",
  anesthesiaLimitTable:
    "Picking the local anesthetic limit table: real, on the shared demo; the reset puts it back to none picked",
  givenInTheatre:
    "What was given in theatre, read from the visitor's own copy of a chart: a read, nothing is stored",
  listFacts:
    "The theatre list's facts about running cases, read from the visitor's own copy of the list and its charts: a read, nothing is stored",
  anesthesiaSetup:
    "The clearance setting, the drug list and the templates change the record for every visitor: view only",
  anesthesiaListHistory:
    "The history of the drug list and the templates: the seed's sample lines, the same for every visitor, since neither list can be saved here. A read, nothing is stored",
  missionDrugs:
    "A mission's Drugs page (admins): what the records of the visitor's own copies say was used and what was asked for. A read, nothing is stored",
  drugSheet:
    "A mission's drugs sheet (on site, needed, notes): real, in the visitor's own space; the reset puts the seed's rows back",
  drugReports:
    "Ask the clinic, for the people who keep a mission's drugs sheet: links, their reports, taking lines, in the visitor's own space; the reset removes them",
  localReport:
    "The page for local staff, outside sign-in: a link a visitor made opens with its code, and a report lands in that visitor's own space with the same caps as anywhere; the reset removes it",
  drugNames:
    "Names to tick for a mission's drugs sheet, for the people who keep it: the drug list, the templates' drug buttons, and the names the records of the visitor's own copies of completed missions hold. A read, nothing is stored",
  myCases:
    "My cases: each visitor plans on their own copy of the clinic's missions (settings, drafts, publications, calls); the reset undoes it",
  myCasesChat:
    "My cases: posting the day list into a mission's group chat would reach a chat every visitor shares",
  backups: "A restore replaces the database; backups hold the real server's data",
  server: "Describes or operates the real server",
  tokens: "Holds or uses real bot and push tokens",
  storageView: "Image storage: view only",
  upload: "No file reaches a demo server",
  mediaMessage:
    "A chat message that points at a stored file. A demo stores none; both clients keep media on the device",
  signUp: "Sign-up is off on the demo",
  password: "Shared accounts: no password reset or change",
  secondFactor: "Shared accounts: no authenticator or passkey setup",
  recoveryCode:
    "Signing in with a backup or temporary code: a demo makes neither, so there is none to use",
  ownProfile: "Shared accounts: the profile photo and Telegram link stay as seeded",
  pushDevice: "Registering a push device succeeds and stores nothing",
  patientBot: "Called by the patient bot, which a demo doesn't run; it messages a patient",
  codeListNotice: "Closing the code list reminder: real, on the shared admin account",
  exchangeView: "Data exchange: view only. Lists, settings and made-up charts",
  exchangeFiles: "Data exchange files: imports and exports store files, and a demo stores none",
  exchangeLookup:
    "Finds patients across the server for a new job, and a demo starts no jobs (each visitor's patients are their own)",
  openemr: "Reaches an outside OpenEMR server, or sends to one",
  apiClients: "FHIR API clients get keys that read the server: none are registered on a demo",
  cliKeys: "Command-line keys sign in from outside the browser: none are made on a demo",
  fhirApi: "The FHIR API answers registered clients only, and a demo has none",
  ownDemoAccount:
    "A visitor's own demo account, found by the random id only they hold: whether it exists and what kind it is. Names no account",
  ownAdminRights:
    "A visitor gives or takes the admin rights of their own demo account. The route takes the account from the session and refuses a seeded one",
  sampleIntake:
    "The old name of Add demo patients (phone builds released with it): five made-up Arabic patients from the pool. The route takes the account from the session and refuses anyone who is not a visitor",
  addPatients:
    "A visitor adds five made-up patients from the demo's pool to their own space (and sees how many are left) and MedGemma reads them. The route takes the account from the session and refuses anyone who is not a visitor",
  ownSetup:
    "A visitor switches their own demo between surgical missions and telehealth. The route takes the account from the session, refuses anyone who is not a visitor, and touches only their own space",
  accessRecord: "The chart access record: visitors' own opens and looks, real, the reset empties it",
  accessRetention: "How long the chart access record is kept applies to every visitor: view only",
  testAccounts:
    "Never switched on together with a demo: the address answers like one without a route, and this rule says what such an address gets anyway",
} as const;

const read = (route: string, decision: DemoDecision, why: string): DemoRule => ({
  route,
  read: decision,
  why,
});
const write = (route: string, decision: DemoDecision, why: string): DemoRule => ({
  route,
  write: decision,
  why,
});
const both = (
  route: string,
  readDecision: DemoDecision,
  writeDecision: DemoDecision,
  why: string,
): DemoRule => ({ route, read: readDecision, write: writeDecision, why });

/** Every route under /api/admin, one rule each. */
const ADMIN_RULES: DemoRule[] = [
  // ── Reads ──────────────────────────────────────────────────────────────────
  read("/api/admin/GET/admin-mgmt-search", "allow", WHY.people),
  read("/api/admin/GET/admin-notifications", "allow", WHY.announcements),
  read("/api/admin/GET/auth-migration/status", "block", WHY.server),
  read("/api/admin/GET/backups", "block", WHY.backups),
  read("/api/admin/GET/backups/[id]", "block", WHY.backups),
  read("/api/admin/GET/backups/[id]/auth-preflight", "block", WHY.backups),
  read("/api/admin/GET/backups/[id]/preview", "block", WHY.backups),
  read("/api/admin/GET/backups/storage-files", "block", WHY.backups),
  read("/api/admin/GET/backups/upload-parts/[uploadId]", "block", WHY.backups),
  read("/api/admin/GET/beta-features", "allow", WHY.betaFeatures),
  read("/api/admin/GET/modules", "allow", WHY.modules),
  read("/api/admin/GET/call-logs", "allow", WHY.people),
  read("/api/admin/GET/chart-access", "allow", WHY.accessRecord),
  read("/api/admin/GET/chart-looks", "allow", WHY.accessRecord),
  read("/api/admin/GET/central-notifications", "allow", WHY.announcements),
  read("/api/admin/GET/confirmed-users", "allow", WHY.people),
  read("/api/admin/GET/denied-users", "allow", WHY.people),
  read("/api/admin/GET/doctor-specialty-breakdown", "allow", WHY.people),
  read("/api/admin/GET/existing-admins", "allow", WHY.people),
  read("/api/admin/GET/existing-users", "allow", WHY.people),
  read("/api/admin/GET/forgot-password/user-search", "block", WHY.accounts),
  read("/api/admin/GET/two-factor", "block", WHY.accounts),
  read("/api/admin/GET/two-factor-reset-requests", "block", WHY.accounts),
  read("/api/admin/GET/image-storage/list", "allow", WHY.storageView),
  read("/api/admin/GET/image-storage/owner", "allow", WHY.storageView),
  read("/api/admin/GET/image-storage/signed-url", "allow", WHY.storageView),
  read("/api/admin/GET/image-storage/stats", "allow", WHY.storageView),
  read("/api/admin/GET/legal-documents", "allow", WHY.orgView),
  read("/api/admin/GET/med-orders", "allow", WHY.missions),
  read("/api/admin/GET/mission-members", "allow", WHY.missions),
  read("/api/admin/GET/mission-requests", "allow", WHY.missions),
  read("/api/admin/GET/missions", "allow", WHY.missions),
  read("/api/admin/GET/month-names", "allow", WHY.monthNames),
  read("/api/admin/GET/new-users", "allow", WHY.people),
  read("/api/admin/GET/org-profile", "allow", WHY.orgView),
  read("/api/admin/GET/privacy-settings", "allow", WHY.privacySettings),
  read("/api/admin/GET/patient-intake", "allow", WHY.missions),
  read("/api/admin/GET/phone-builds", "allow", WHY.people),
  read("/api/admin/GET/search-users", "allow", WHY.people),
  read("/api/admin/GET/server-links", "block", WHY.server),
  read("/api/admin/GET/server-report", "block", WHY.server),
  read("/api/admin/GET/server-setup", "block", WHY.server),
  read("/api/admin/GET/setup-checklist", "block", WHY.server),
  read("/api/admin/GET/storage-encryption", "block", WHY.server),
  read("/api/admin/GET/statistics/doctor-specialty-spread", "allow", WHY.people),
  read("/api/admin/GET/statistics/patient-specialty-spread", "allow", WHY.clinical),
  read("/api/admin/GET/statistics/summary", "allow", WHY.people),
  read("/api/admin/GET/user-notifications", "allow", WHY.announcements),
  read("/api/admin/get-medical-license", "allow", WHY.people),
  read("/api/admin/notifications/validate-apns", "block", WHY.tokens),
  read("/api/admin/patients/search", "allow", WHY.clearTestData),
  read("/api/admin/profile-update-requests", "allow", WHY.people),
  read("/api/admin/push-devices", "block", WHY.tokens),
  read("/api/admin/staff-bot/deliveries", "block", WHY.tokens),

  // ── Writes that really happen ─────────────────────────────────────────────
  write("/api/admin/POST/approve-users", "allow", WHY.people),
  write("/api/admin/POST/re-approve-users", "allow", WHY.people),
  write("/api/admin/POST/assign-mission-members", "allow", WHY.missions),
  write("/api/admin/POST/create-mission", "allow", WHY.missions),
  write("/api/admin/POST/update-mission", "allow", WHY.missions),
  write("/api/admin/POST/delete-mission", "allow", WHY.missions),
  write("/api/admin/POST/review-mission-request", "allow", WHY.missions),
  write("/api/admin/POST/set-active-intake-mission", "allow", WHY.missions),
  write("/api/admin/POST/patient-intake", "allow", WHY.missions),
  write("/api/admin/POST/notifications", "allow", WHY.announcements),
  write("/api/admin/patients/delete", "allow", WHY.clearTestData),
  write("/api/admin/profile-update-requests/[requestId]", "allow", WHY.people),

  // deny-users takes any user id; on a demo the route itself lets only
  // people who are waiting for approval be denied (plan Q14).
  write("/api/admin/POST/deny-users", "allow", WHY.denyWaiting),

  // ── Writes that are blocked ───────────────────────────────────────────────
  write("/api/admin/POST/deny-existing-users", "block", WHY.lockOut),
  write("/api/admin/POST/chart-access-retention", "block", WHY.accessRetention),
  write("/api/admin/POST/end-chart-look", "allow", WHY.accessRecord),
  write("/api/admin/POST/admin-mgmt-add", "block", WHY.lockOut),
  write("/api/admin/POST/admin-mgmt-remove", "block", WHY.lockOut),
  write("/api/admin/POST/sign-out-phones", "block", WHY.lockOut),
  both("/api/admin/management", "allow", "block", WHY.lockOut),
  write("/api/admin/POST/create-user", "block", WHY.accounts),
  write("/api/admin/POST/send-user-email", "block", WHY.accounts),
  write("/api/admin/POST/send-password-reset-email", "block", WHY.accounts),
  write("/api/admin/POST/forgot-password-link", "block", WHY.accounts),
  write("/api/admin/POST/reset-two-factor", "block", WHY.lockOut),
  write("/api/admin/POST/two-factor-reset-requests", "block", WHY.lockOut),
  write("/api/admin/POST/two-factor-reset-requests/decide", "block", WHY.lockOut),
  write("/api/admin/POST/two-factor-reset-requests/code", "block", WHY.lockOut),
  write("/api/admin/POST/clear-sign-in-limit", "block", WHY.accounts),
  write("/api/admin/POST/clear-expired-password-links", "block", WHY.accounts),
  write("/api/admin/get-token-expiry", "block", WHY.accounts),
  write("/api/admin/validate-verification-access", "block", WHY.accounts),
  write("/api/admin/verify-user-code", "block", WHY.accounts),
  write("/api/admin/POST/beta-features", "block", WHY.betaFeatures),
  write("/api/admin/POST/modules", "block", WHY.modules),
  write("/api/admin/POST/org-profile", "block", WHY.orgView),
  write("/api/admin/POST/privacy-settings", "block", WHY.privacySettings),
  write("/api/admin/POST/month-names", "block", WHY.monthNames),
  write("/api/admin/POST/org-logo", "block", WHY.orgView),
  write("/api/admin/POST/legal-documents", "block", WHY.orgView),
  write("/api/admin/POST/backups/create-server", "block", WHY.backups),
  write("/api/admin/POST/backups/upload", "block", WHY.backups),
  write("/api/admin/POST/backups/upload-encrypted", "block", WHY.backups),
  write("/api/admin/POST/backups/upload-parts", "block", WHY.backups),
  write("/api/admin/POST/backups/upload-parts/[uploadId]/parts/[partNumber]", "block", WHY.backups),
  write("/api/admin/POST/backups/upload-parts/[uploadId]/finish", "block", WHY.backups),
  write("/api/admin/POST/backups/upload-parts/[uploadId]/cancel", "block", WHY.backups),
  write("/api/admin/POST/backups/restore", "block", WHY.backups),
  write("/api/admin/POST/backups/[id]/delete", "block", WHY.backups),
  write("/api/admin/POST/backups/[id]/download-encrypted", "block", WHY.backups),
  write("/api/admin/POST/setup-checklist", "block", WHY.server),
  write("/api/admin/POST/storage-encryption", "block", WHY.server),
  write("/api/admin/push-devices/[id]", "block", WHY.tokens),
  write("/api/admin/push-devices/[id]/test", "block", WHY.tokens),
  both("/api/admin/push-gateway", "block", "block", WHY.tokens),
  write("/api/admin/push-gateway/actions", "block", WHY.tokens),
  both("/api/admin/staff-bot", "block", "block", WHY.tokens),
  both("/api/admin/test-accounts/remove", "allow", "block", WHY.testAccounts),
  both("/api/admin/test-accounts/overview", "allow", "block", WHY.testAccounts),
  write("/api/admin/staff-bot/actions", "block", WHY.tokens),
  // MedGemma (docs/features/medgemma): a demo connects no model; its settings are the server's.
  both("/api/admin/medgemma", "block", "block", WHY.server),
  write("/api/admin/medgemma/test-prompt", "block", WHY.server),
  write("/api/admin/medgemma/run-now", "block", WHY.server),

  // ── OpenEMR compatibility: code lists and data exchange ──────────────────
  read("/api/admin/GET/code-list-notices", "allow", WHY.codeListNotice),
  write("/api/admin/POST/code-list-notices", "allow", WHY.codeListNotice),
  // Import and export jobs (file exchange). Starting one stores a file (an upload or the export
  // files); stepping, confirming, undoing or handing over acts on a job, and none can start.
  both("/api/admin/data-exchange/jobs", "allow", "block", WHY.exchangeFiles),
  read("/api/admin/data-exchange/jobs/[id]", "allow", WHY.exchangeView),
  write("/api/admin/data-exchange/jobs/[id]/cancel", "block", WHY.exchangeFiles),
  write("/api/admin/data-exchange/jobs/[id]/confirm", "block", WHY.exchangeFiles),
  read("/api/admin/data-exchange/jobs/[id]/files/[resourceType]", "block", WHY.exchangeFiles),
  write("/api/admin/data-exchange/jobs/[id]/hand-over", "block", WHY.exchangeFiles),
  read("/api/admin/data-exchange/jobs/[id]/patient-names", "allow", WHY.exchangeView),
  write("/api/admin/data-exchange/jobs/[id]/step", "block", WHY.exchangeFiles),
  write("/api/admin/data-exchange/jobs/[id]/undo", "block", WHY.exchangeFiles),
  read("/api/admin/data-exchange/lookup", "block", WHY.exchangeLookup),
  read("/api/admin/data-exchange/patients/[ref]/bundle", "allow", WHY.exchangeView),
  read("/api/admin/data-exchange/practitioners", "allow", WHY.exchangeView),
  // The OpenEMR connection: its status is shown; connecting, signing in, checking a
  // certificate, testing, pulling and sending all reach the outside server.
  both("/api/admin/data-exchange/connection", "allow", "block", WHY.openemr),
  read("/api/admin/data-exchange/connection/callback", "block", WHY.openemr),
  write("/api/admin/data-exchange/connection/certificate", "block", WHY.openemr),
  write("/api/admin/data-exchange/connection/pull", "block", WHY.openemr),
  write("/api/admin/data-exchange/connection/readiness", "block", WHY.openemr),
  write("/api/admin/data-exchange/connection/send", "block", WHY.openemr),
  read("/api/admin/data-exchange/connection/sign-in", "block", WHY.openemr),
  write("/api/admin/data-exchange/connection/test", "block", WHY.openemr),
  // Automatic sending to OpenEMR: the card and its lists are shown; every change is blocked.
  both("/api/admin/data-exchange/auto-send", "allow", "block", WHY.openemr),
  read("/api/admin/data-exchange/auto-send/patients", "allow", WHY.exchangeView),
  write("/api/admin/data-exchange/auto-send/pause", "block", WHY.openemr),
  write("/api/admin/data-exchange/auto-send/resume", "block", WHY.openemr),
  write("/api/admin/data-exchange/auto-send/retry", "block", WHY.openemr),
  write("/api/admin/data-exchange/auto-send/start", "block", WHY.openemr),
  write("/api/admin/data-exchange/auto-send/tick", "block", WHY.openemr),
  // FHIR API clients: the (empty) list and its exports are shown; registering, editing and
  // revoking are blocked.
  both("/api/admin/data-exchange/api-clients", "allow", "block", WHY.apiClients),
  write("/api/admin/data-exchange/api-clients/[id]", "block", WHY.apiClients),
  write("/api/admin/data-exchange/api-clients/[id]/revoke", "block", WHY.apiClients),
  read("/api/admin/data-exchange/api-clients/exports", "allow", WHY.apiClients),
  // Command-line keys: blocked whole. Loading the list also sends expiry notices.
  both("/api/admin/data-exchange/cli-keys", "block", "block", WHY.cliKeys),
  write("/api/admin/data-exchange/cli-keys/[id]", "block", WHY.cliKeys),
];

/** Routes outside /api/admin that a demo doesn't run as usual. */
const OTHER_RULES: DemoRule[] = [
  // ── Files: every route that stores one ────────────────────────────────────
  write("/api/patient/[id]/upload-photo", "block", WHY.upload),
  write("/api/telegram-thread/[telegramChatId]/upload-photo", "block", WHY.upload),
  write("/api/telegram-thread/[telegramChatId]/upload-audio", "block", WHY.upload),
  // The second half of sending a photo or a voice note to a patient: it takes
  // the address of the file the upload stored. With no upload there is none.
  write("/api/telegram-thread/[telegramChatId]/send-photo", "block", WHY.mediaMessage),
  write("/api/telegram-thread/[telegramChatId]/send-audio", "block", WHY.mediaMessage),
  write("/api/internal-messages/[id]/upload-photo", "block", WHY.upload),
  write("/api/internal-messages/[id]/upload-audio", "block", WHY.upload),
  write("/api/internal-messages/[id]/upload-document", "block", WHY.upload),
  write("/api/missions/[missionId]/upload-attachment", "block", WHY.upload),
  write("/api/missions/[missionId]/upload-hospital-image", "block", WHY.upload),
  write("/api/notifications/admin/upload-image", "block", WHY.upload),
  write("/api/video-call/capture", "block", WHY.upload),
  write("/api/video-call/[sessionId]/upload-audio", "block", WHY.upload),
  write("/api/user/upload-photo", "block", WHY.upload),
  write("/api/upload-license", "block", WHY.upload),
  // Sending feedback can carry a screenshot. The text goes through; the
  // route refuses a request with a file (plan Q13, FILES_REFUSED_IN_ROUTE).
  write("/api/feedback", "allow", WHY.feedbackText),
  write("/api/setup/upload-and-preview", "block", WHY.backups),
  write("/api/setup/restore", "block", WHY.backups),

  // ── Accounts ──────────────────────────────────────────────────────────────
  write("/api/auth/signup", "block", WHY.signUp),
  write("/api/admin-signup/confirm-account", "block", WHY.signUp),
  write("/api/admin-signup/validate-token", "block", WHY.signUp),
  write("/api/admin-signup/send-follow-up", "block", WHY.accounts),
  write("/api/auth/forgot-password/admin-pw-reset", "block", WHY.password),
  write("/api/auth/forgot-password/reset-password", "block", WHY.password),
  write("/api/auth/forgot-password/send-verification-code", "block", WHY.password),
  write("/api/auth/forgot-password/verify-code", "block", WHY.password),
  read("/api/auth/forgot-password/validate-code", "block", WHY.password),
  write("/api/user/change-password", "block", WHY.password),
  write("/api/auth/totp", "block", WHY.secondFactor),
  write("/api/auth/totp/setup", "block", WHY.secondFactor),
  write("/api/auth/totp/verify-setup", "block", WHY.secondFactor),
  write("/api/user/recovery-codes", "block", WHY.secondFactor),
  write("/api/auth/2fa/recovery", "block", WHY.recoveryCode),
  write("/api/auth/webauthn/register/options", "block", WHY.secondFactor),
  write("/api/auth/webauthn/register/verify", "block", WHY.secondFactor),
  write("/api/auth/webauthn/passkeys/[id]", "block", WHY.secondFactor),
  write("/api/user/delete-photo", "block", WHY.ownProfile),
  write("/api/staff-bot/link-token", "block", WHY.ownProfile),
  write("/api/staff-bot/link", "block", WHY.ownProfile),
  write("/api/staff-bot/confirm", "block", WHY.ownProfile),
  write("/api/staff-bot/test", "block", WHY.tokens),

  // ── Push ──────────────────────────────────────────────────────────────────
  write("/api/user/device-token", "simulate", WHY.pushDevice),

  // ── The patient bot's own routes ──────────────────────────────────────────
  write("/api/telegram-thread/new-thread", "block", WHY.patientBot),

  // ── Admin tools that live outside /api/admin ──────────────────────────────
  read("/api/powersync/processed-queue", "block", WHY.server),
  read("/api/powersync/sync-stats", "block", WHY.server),
  read("/api/powersync/account-switches", "block", WHY.server),
  read("/api/notifications/health", "block", WHY.server),
  // The phone's Push status tab still reads these two (app/api/notifications/*/route.ts).
  read("/api/notifications/gorush-health", "block", WHY.server),
  read("/api/notifications/stats", "block", WHY.server),
  read("/api/translation/cache/stats", "block", WHY.server),
  write("/api/translation/cache/clear", "block", WHY.server),

  // ── The anesthesia record (a beta feature the demo has on) ────────────────
  // Every route has its rule, so a new one forces a decision (policy.test.ts walks the folder).
  // None stores a file and none sends anything outside the server.
  both("/api/anesthesia/cases", "allow", "allow", WHY.anesthesiaRecord),
  both("/api/anesthesia/cases/[caseId]", "allow", "allow", WHY.anesthesiaRecord),
  both("/api/anesthesia/[table]", "allow", "allow", WHY.anesthesiaRecord),
  write("/api/anesthesia/[table]/[id]", "allow", WHY.anesthesiaRecord),
  both("/api/anesthesia/mission-settings", "allow", "allow", WHY.anesthesiaRound2),
  both("/api/anesthesia/requests", "allow", "allow", WHY.anesthesiaRound2),
  both("/api/anesthesia/requests/[id]", "allow", "allow", WHY.anesthesiaRound2),
  both("/api/anesthesia/clearance", "allow", "allow", WHY.anesthesiaRecord),
  read("/api/anesthesia/given", "allow", WHY.givenInTheatre),
  read("/api/anesthesia/list-facts", "allow", WHY.listFacts),
  read("/api/anesthesia/list-changes", "allow", WHY.anesthesiaListHistory),
  read("/api/anesthesia/mission-drugs", "allow", WHY.missionDrugs),
  both("/api/anesthesia/drug-sheet", "allow", "allow", WHY.drugSheet),
  read("/api/anesthesia/drug-names", "allow", WHY.drugNames),
  both("/api/anesthesia/drug-reports", "allow", "allow", WHY.drugReports),
  both("/api/mission-drug-report/[id]", "allow", "allow", WHY.localReport),
  write("/api/mission-drug-report/[id]/unlock", "allow", WHY.localReport),
  both("/api/anesthesia/limit-table", "allow", "allow", WHY.anesthesiaLimitTable),
  // Reading these three stays open (the phone and the chart need the lists); a rule that
  // names only the write is what adminSections.test.ts asks of a part shown without controls.
  write("/api/anesthesia/clearance-setting", "block", WHY.anesthesiaSetup),
  write("/api/anesthesia/drug-list", "block", WHY.anesthesiaSetup),
  write("/api/anesthesia/templates", "block", WHY.anesthesiaSetup),

  // ── My cases (docs/features/my-cases/contract.md, Demo spaces) ────────────
  // Rows are the visitor's own (demo_space); only the chat post reaches something shared.
  both("/api/my-cases/settings", "allow", "allow", WHY.myCases),
  both("/api/my-cases/settings/copy", "allow", "allow", WHY.myCases),
  write("/api/my-cases/roles", "allow", WHY.myCases),
  write("/api/my-cases/local-staff", "allow", WHY.myCases),
  both("/api/my-cases/cases", "allow", "allow", WHY.myCases),
  write("/api/my-cases/cases/[caseId]", "allow", WHY.myCases),
  write("/api/my-cases/cases/[caseId]/cancel", "allow", WHY.myCases),
  write("/api/my-cases/cases/[caseId]/confirm", "allow", WHY.myCases),
  write("/api/my-cases/cases/[caseId]/start", "allow", WHY.myCases),
  write("/api/my-cases/cases/[caseId]/assignments", "allow", WHY.myCases),
  write("/api/my-cases/cases/[caseId]/calls", "allow", WHY.myCases),
  write("/api/my-cases/assignments/[id]/remove", "allow", WHY.myCases),
  write("/api/my-cases/calls/[callId]/answer", "allow", WHY.myCases),
  write("/api/my-cases/calls/[callId]/close", "allow", WHY.myCases),
  both("/api/my-cases/drafts", "allow", "allow", WHY.myCases),
  write("/api/my-cases/drafts/discard", "allow", WHY.myCases),
  write("/api/my-cases/publish", "allow", WHY.myCases),
  write("/api/my-cases/import", "allow", WHY.myCases),
  read("/api/my-cases/day-list", "allow", WHY.myCases),
  write("/api/my-cases/chat-post", "block", WHY.myCasesChat),
  // Round 2 (contract: Round 2): room teams, durations, a patient's clearing plan and start.
  both("/api/my-cases/room-teams", "allow", "allow", WHY.myCases),
  write("/api/my-cases/room-teams/copy-previous", "allow", WHY.myCases),
  read("/api/my-cases/durations", "allow", WHY.myCases),
  write("/api/my-cases/patients/[patientId]/clearing-plan", "allow", WHY.myCases),
  write("/api/my-cases/patients/[patientId]/start", "allow", WHY.myCases),

  // ── OpenEMR compatibility outside /api/admin ──────────────────────────────
  // The command line: its handshake (contract version and commit, no data) answers, so the
  // CLI can say why it stops; pairing, tokens and the key's own routes are blocked.
  write("/api/cli/pair", "block", WHY.cliKeys),
  write("/api/cli/token", "block", WHY.cliKeys),
  both("/api/cli/keys/self", "block", "block", WHY.cliKeys),
  // My cases through a key (firstline cases list, export, import): no key can be paired here.
  read("/api/cli/cases", "block", WHY.cliKeys),
  write("/api/cli/cases/import", "block", WHY.cliKeys),
  write("/api/cli/cases/publish", "block", WHY.cliKeys),
  // MedGemma's hold from a deploy (Builds and the model): the deploy token only, no patient data;
  // the demo runs no model, so a hold there only proves the path.
  both("/api/medgemma/hold", "allow", "allow", WHY.medgemmaHold),
  // Automatic sending's tick from the telegram-bots container: it sends to OpenEMR.
  write("/api/data-exchange/internal/auto-send/tick", "block", WHY.openemr),
  // The FHIR API, token and data routes alike (it answers 404 anyway while no client exists).
  both("/api/fhir/[[...path]]", "block", "block", WHY.fhirApi),

  // ── The demo's own routes for a visitor's account ─────────────────────────
  // Entering (/api/demo/session), leaving and the reset call are allowed by the rule for
  // everything outside /api/admin; these are listed so that what they may do is written down.
  write("/api/demo/visitor", "allow", WHY.ownDemoAccount),
  write("/api/demo/me", "allow", WHY.ownAdminRights),
  write("/api/demo/setup", "allow", WHY.ownSetup),
  write("/api/demo/sample-intake", "allow", WHY.sampleIntake),
  both("/api/demo/patients/add", "allow", "allow", WHY.addPatients),
];

export const DEMO_RULES: readonly DemoRule[] = [...ADMIN_RULES, ...OTHER_RULES];

/**
 * Files outside app/api that store a file, and the routes that reach them.
 * policy.test.ts fails when another one appears, or when one of these routes
 * stops being blocked.
 */
export const INDIRECT_UPLOADERS: Readonly<Record<string, readonly string[]>> = {
  "lib/org/logo.ts": ["/api/admin/POST/org-logo"],
  // Data exchange (OpenEMR plan): an import's uploaded file, the export-all files and the FHIR
  // API's bulk export files. Jobs are stepped by the step route and by the ticks.
  "lib/fhir/jobs/files.ts": ["/api/admin/data-exchange/jobs"],
  "lib/fhir/export/exportAll.ts": [
    "/api/admin/data-exchange/jobs/[id]/step",
    "/api/data-exchange/internal/auto-send/tick",
  ],
  "lib/fhir/api/bulk/storage.ts": [
    "/api/fhir/[[...path]]",
    "/api/admin/data-exchange/jobs/[id]/step",
    "/api/data-exchange/internal/auto-send/tick",
  ],
};

/**
 * Helpers that answer the contract's 403 for the routes that call them (their catch calls
 * demoBlockedResponse), keyed by file, with the call a route makes. policy.test.ts accepts a
 * route that stores a file through one of these in place of its own demoBlockedResponse().
 */
export const DEMO_BLOCKED_WRAPPERS: Readonly<Record<string, string>> = {
  "lib/fhir/jobs/http.ts": "withAdmin(",
  "lib/fhir/api/handlers.ts": "dispatchApiRequest(",
};

/**
 * Routes that can store a file and are allowed all the same, because on a
 * demo the route itself refuses a request that carries one (with the
 * contract's 403) and lets the rest of the request through. Every other
 * route that stores a file is blocked whole. policy.test.ts checks that each
 * route named here really has that refusal.
 */
export const FILES_REFUSED_IN_ROUTE: readonly string[] = ["/api/feedback"];

/**
 * Admin routes that are allowed and narrow what they accept on a demo inside
 * the route (the policy sees only the method and the address). policy.test.ts
 * checks that each still asks isDemo().
 */
export const NARROWED_IN_ROUTE: readonly string[] = ["/api/admin/POST/deny-users"];

const ADMIN_PREFIX = ["api", "admin"];

/** "/api/admin/x/?a=1" → ["api", "admin", "x"]. Encoded segments are decoded. */
function segmentsOf(pathname: string): string[] {
  const path = pathname.split(/[?#]/, 1)[0];
  return path
    .split("/")
    .filter((segment) => segment !== "" && segment !== ".")
    .map((segment) => {
      try {
        return decodeURIComponent(segment);
      } catch {
        return segment;
      }
    });
}

const startsWith = (segments: string[], prefix: string[]) =>
  prefix.every((part, i) => segments[i] === part);

interface CompiledRule {
  rule: DemoRule;
  parts: string[];
  /** Literal segments: the more, the more specific. */
  literals: number;
}

const isParam = (part: string) => part.startsWith("[") && part.endsWith("]");
const isCatchAll = (part: string) => part.startsWith("[...");
const isOptionalCatchAll = (part: string) => part.startsWith("[[...");

const COMPILED: CompiledRule[] = DEMO_RULES.map((rule) => {
  const parts = rule.route.split("/").filter(Boolean);
  return { rule, parts, literals: parts.filter((p) => !isParam(p)).length };
});

function matches(parts: string[], segments: string[]): boolean {
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (isOptionalCatchAll(part)) return segments.length >= i;
    if (isCatchAll(part)) return segments.length > i;
    if (i >= segments.length) return false;
    if (!isParam(part) && part !== segments[i]) return false;
  }
  return parts.length === segments.length;
}

/** The rule for an address, or undefined. A literal route beats a "[param]" one. */
export function demoRuleFor(pathname: string): DemoRule | undefined {
  const segments = segmentsOf(pathname);
  let best: CompiledRule | undefined;
  for (const candidate of COMPILED) {
    if (!matches(candidate.parts, segments)) continue;
    if (!best || candidate.literals > best.literals) best = candidate;
  }
  return best?.rule;
}

/**
 * What a demo server does with this request. Pure: it does not check whether
 * the server is a demo, and it reads only the method and the path.
 */
export function demoDecision(method: string, pathname: string): DemoDecision {
  const segments = segmentsOf(pathname);
  if (segments[0] !== "api") return "allow";

  const verb = method.toUpperCase();
  // A preflight carries no action of its own.
  if (verb === "OPTIONS") return "allow";
  const kind = verb === "GET" || verb === "HEAD" ? "read" : "write";

  const explicit = demoRuleFor(pathname)?.[kind];
  if (explicit) return explicit;

  // No rule, or the rule says nothing about this kind of request.
  if (startsWith(segments, ADMIN_PREFIX)) return kind === "write" ? "block" : "allow";
  return "allow";
}
