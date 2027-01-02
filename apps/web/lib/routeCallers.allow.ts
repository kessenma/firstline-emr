// apps/web/lib/routeCallers.allow.ts
//
// proxy.ts passes every /api request on to its handler, so each handler checks who is
// calling. routeCallers.guard.test.ts walks every route file under app/api and passes the
// ones that ask for a staff session (through lib/dal.ts, or a helper that wraps it) or for
// the service key, once per handler. A route file that does neither must be listed here,
// with the kind of route it is and the reason it answers without that check. A route that is
// neither checked nor listed fails the guard; so does an entry that is no longer needed.
//
// Before adding an entry: a route for staff calls verifySessionFromRequest (and the chart
// rule, for a patient's record); a route for the organization's own services checks the
// service key. An entry is for a step that comes before there is a session, for a caller
// who proves who they are another way, and for the few routes that are public on purpose.

export type OpenRouteKind =
  /** A step before there is a session: sign-in, sign-up, recovery, first-run setup, entering a demo. */
  | "before-sign-in"
  /** The caller is checked another way: a token, a code, a signature or a client's key. */
  | "own-gate"
  /** Reads the staff session, but not through lib/dal.ts. */
  | "other-session"
  /** Asks for a staff session through lib/dal.ts, in one place that all its handlers share. */
  | "shared-check"
  /** Open on purpose: nothing in the answer is for staff only. */
  | "public"
  /** No decision yet; the route is as it was. See the lead before changing or copying it. */
  | "undecided";

export interface OpenRoute {
  /** The route file, from apps/web. */
  file: string;
  kind: OpenRouteKind;
  /**
   * For own-gate, other-session and shared-check: the call in the file that does the
   * checking. The guard fails when the file no longer holds it.
   */
  holds?: string;
  /** One line: why the route answers without the staff session or service key check. */
  why: string;
}

const SIGN_IN = "A step of signing in: there is no session until it is done.";
const RECOVERY = "A step of resetting a forgotten password: the person cannot sign in.";
const INVITATION = "A step of accepting an invitation, before the new person can sign in.";
const DEMO = "Entering or leaving a demo needs no account; answers 404 on a server that is not a demo.";
const RX_GATE = "A patient or pharmacist with a prescription link, behind the prescription's access gate.";
const CALL_INVITE = "The patient in a video call, known by the call's invite link.";
const TEST_ACCOUNTS_CLI =
  "Test accounts from the command-line tool: lib/testAccounts/http.ts asks for the key's token (withCli); other methods answer 405; switched off, as an address with no route.";
export const OPEN_ROUTES: readonly OpenRoute[] = [
  // ── Signing in ────────────────────────────────────────────────────────────────────────
  { file: "app/api/auth/[...nextauth]/route.ts", kind: "before-sign-in", why: "The web sign-in itself (NextAuth)." },
  { file: "app/api/auth/mobile-login/route.ts", kind: "before-sign-in", why: "The phone's sign-in itself." },
  { file: "app/api/auth/mobile-login/verify-2fa/route.ts", kind: "before-sign-in", why: SIGN_IN },
  { file: "app/api/auth/totp/verify/route.ts", kind: "before-sign-in", why: SIGN_IN },
  { file: "app/api/auth/2fa/recovery/route.ts", kind: "before-sign-in", why: SIGN_IN },
  { file: "app/api/auth/2fa/telegram/start/route.ts", kind: "before-sign-in", why: SIGN_IN },
  { file: "app/api/auth/2fa/telegram/status/route.ts", kind: "before-sign-in", why: SIGN_IN },
  { file: "app/api/auth/webauthn/authenticate/options/route.ts", kind: "before-sign-in", why: SIGN_IN },
  { file: "app/api/auth/webauthn/authenticate/verify/route.ts", kind: "before-sign-in", why: SIGN_IN },
  { file: "app/api/oidc/[...oidc]/route.ts", kind: "before-sign-in", why: "Admin single sign-on: the provider's own addresses, called by the identity service and the browser it redirects." },
  { file: "app/api/oidc/interaction/route.ts", kind: "before-sign-in", why: "Admin single sign-on: the sign-in step of an interaction the provider started." },

  // ── Signing up and invitations ────────────────────────────────────────────────────────
  { file: "app/api/auth/signup/route.ts", kind: "before-sign-in", why: "Sign-up itself: the new account waits for an admin's approval." },
  { file: "app/api/auth/signup/email-check/route.ts", kind: "before-sign-in", why: "The sign-up form asks whether an address is taken." },
  { file: "app/api/auth/signup/missions/route.ts", kind: "before-sign-in", why: "The sign-up form's list of missions to join: names only." },
  { file: "app/api/admin-signup/confirm-account/route.ts", kind: "before-sign-in", why: INVITATION },
  { file: "app/api/admin-signup/validate-token/route.ts", kind: "before-sign-in", why: INVITATION },
  { file: "app/api/admin/validate-verification-access/route.ts", kind: "before-sign-in", why: INVITATION },
  { file: "app/api/admin/verify-user-code/route.ts", kind: "before-sign-in", why: INVITATION },

  // ── A forgotten password ──────────────────────────────────────────────────────────────
  { file: "app/api/auth/forgot-password/send-verification-code/route.ts", kind: "before-sign-in", why: RECOVERY },
  { file: "app/api/auth/forgot-password/validate-code/route.ts", kind: "before-sign-in", why: RECOVERY },
  { file: "app/api/auth/forgot-password/verify-code/route.ts", kind: "before-sign-in", why: RECOVERY },
  { file: "app/api/auth/forgot-password/reset-password/route.ts", kind: "before-sign-in", why: RECOVERY },
  { file: "app/api/auth/forgot-password/admin-pw-reset/route.ts", kind: "before-sign-in", why: RECOVERY },

  // ── First-run setup ───────────────────────────────────────────────────────────────────
  { file: "app/api/setup/check/route.ts", kind: "before-sign-in", why: "First-run setup: says whether the server has no accounts yet, and checks the setup code." },
  { file: "app/api/setup/restore/route.ts", kind: "before-sign-in", why: "First-run setup: restores a backup into a server with no accounts, behind the setup code." },
  { file: "app/api/setup/upload-and-preview/route.ts", kind: "before-sign-in", why: "First-run setup: takes the backup to restore, behind the setup code." },

  // ── The demo ──────────────────────────────────────────────────────────────────────────
  { file: "app/api/demo/session/route.ts", kind: "before-sign-in", why: DEMO },
  { file: "app/api/demo/leave/route.ts", kind: "before-sign-in", why: DEMO },
  { file: "app/api/demo/visitor/route.ts", kind: "before-sign-in", why: DEMO },

  // ── Callers checked another way ───────────────────────────────────────────────────────
  { file: "app/api/cli/keys/self/route.ts", kind: "own-gate", holds: "withCli(", why: "The command-line tool, with its key's token." },
  { file: "app/api/cli/pair/route.ts", kind: "own-gate", holds: "pairCliKey(", why: "The command-line tool pairing, with the one-time code an admin made." },
  { file: "app/api/cli/token/route.ts", kind: "own-gate", holds: "issueCliToken(", why: "The command-line tool asking for a token, with an assertion its paired key signed." },
  { file: "app/api/cli/test-accounts/route.ts", kind: "own-gate", holds: "listRoute(", why: TEST_ACCOUNTS_CLI },
  { file: "app/api/cli/test-accounts/remove/route.ts", kind: "own-gate", holds: "removeRoute(", why: TEST_ACCOUNTS_CLI },
  { file: "app/api/medgemma/hold/route.ts", kind: "own-gate", holds: "answerHold(", why: "A deploy holding MedGemma suggestions, with the deploy token (MEDGEMMA_HOLD_TOKEN); no patient data in or out." },
  { file: "app/api/cli/test-accounts/rotate/route.ts", kind: "own-gate", holds: "rotateRoute(", why: TEST_ACCOUNTS_CLI },
  { file: "app/api/cli/test-accounts/status/route.ts", kind: "own-gate", holds: "statusRoute(", why: TEST_ACCOUNTS_CLI },
  {
    file: "app/api/cli/notices/route.ts",
    kind: "own-gate",
    holds: "sendNoticesRoute(",
    why: "Test notices from the command-line tool: lib/notices/http.ts asks for the key's token (withCli, notices:send); other methods answer 405; switched off with test accounts, as an address with no route.",
  },
  { file: "app/api/cli/cases/route.ts", kind: "own-gate", holds: "withCli(", why: "The command-line tool reading a case list, with its key's token (export scope)." },
  { file: "app/api/cli/cases/import/route.ts", kind: "own-gate", holds: "withCli(", why: "The command-line tool importing a list, with its key's token (import scope)." },
  { file: "app/api/cli/cases/publish/route.ts", kind: "own-gate", holds: "withCli(", why: "The command-line tool publishing drafted days, with its key's token (import scope)." },
  { file: "app/api/fhir/[[...path]]/route.ts", kind: "own-gate", holds: "dispatchApiRequest(", why: "The FHIR API, server to server: every request carries an API client's token." },
  { file: "app/api/livekit/webhook/route.ts", kind: "own-gate", holds: "receiver.receive(", why: "The video service's own calls, proven by its signature." },
  { file: "app/api/video-call/webhook/route.ts", kind: "own-gate", holds: "receiver.receive(", why: "The video service's own calls, proven by its signature." },
  { file: "app/api/video-call/join/route.ts", kind: "own-gate", holds: "videoCallSessions.inviteToken", why: CALL_INVITE },
  { file: "app/api/video-call/media/route.ts", kind: "own-gate", holds: "resolveInviteSession(", why: CALL_INVITE },
  { file: "app/api/video-call/media/delete/route.ts", kind: "own-gate", holds: "resolveInviteSession(", why: CALL_INVITE },
  { file: "app/api/video-call/photo-consent/route.ts", kind: "own-gate", holds: "resolveInviteSession(", why: CALL_INVITE },
  { file: "app/api/video-call/transcription-consent/route.ts", kind: "own-gate", holds: "resolveInviteSession(", why: CALL_INVITE },
  { file: "app/api/video-call/capture/route.ts", kind: "own-gate", holds: "verifyCaptureToken(", why: "The patient's browser sending a photo in a call, with the short-lived token the clinician's side made." },
  { file: "app/api/rx-order-qr-code/patient/[uuid]/route.ts", kind: "own-gate", holds: "loadGatedOrder(", why: RX_GATE },
  { file: "app/api/rx-order-qr-code/patient/[uuid]/cancel/route.ts", kind: "own-gate", holds: "loadGatedOrder(", why: RX_GATE },
  { file: "app/api/rx-order-qr-code/patient/[uuid]/unlock/route.ts", kind: "own-gate", holds: "@/lib/rx-access-gate", why: "The prescription's access gate itself: the patient's code opens it." },
  { file: "app/api/rx-order-qr-code/pharmacy/[uuid]/route.ts", kind: "own-gate", holds: "loadGatedOrder(", why: RX_GATE },
  { file: "app/api/rx-order-qr-code/pharmacy/[uuid]/cancel/route.ts", kind: "own-gate", holds: "loadGatedOrder(", why: RX_GATE },
  { file: "app/api/rx-order-qr-code/pharmacy/[uuid]/unlock/route.ts", kind: "own-gate", holds: "@/lib/rx-access-gate", why: "The prescription's access gate itself: the pharmacist's check opens it." },
  { file: "app/api/mission-drug-report/[id]/unlock/route.ts", kind: "own-gate", holds: "unlockDrugReport(", why: "The check of a link for local staff: the six-digit code opens it, with the prescription pages' throttle and this link's own counters." },
  { file: "app/api/mission-drug-report/[id]/route.ts", kind: "own-gate", holds: "reportProofOf(", why: "Local staff reading the drug names and sending a report, with the short-lived proof their browser got for that one link after its code." },
  { file: "app/api/telegram-intake-form/[token]/route.ts", kind: "own-gate", holds: "validateIntakeToken(", why: "A patient filling in the intake form, with the link the bot sent them." },
  { file: "app/api/media/file/[ticket]/[name]/route.ts", kind: "own-gate", holds: "createFileLinkRoute(", why: "A stored file through a link this server signed for that one file and an hour (lib/storage/fileLinks.ts), made after the file's owner rule was checked; players, image tags and Telegram send no session." },

  // ── A staff session read another way ──────────────────────────────────────────────────
  { file: "app/api/auth/powersync-token/route.ts", kind: "other-session", holds: "getServerSession(", why: "Reads the web session itself to hand out a sync token." },
  { file: "app/api/auth/refresh-powersync/route.ts", kind: "other-session", holds: "checkSessionToken(", why: "The phone renewing its sync token: reads the phone session and the account's approval." },
  { file: "app/api/auth/sign-out/route.ts", kind: "other-session", holds: "checkSessionToken(", why: "A phone signing out: reads its own Bearer session and ends only the session that token names." },
  { file: "app/api/user/check-authorization/route.ts", kind: "other-session", holds: "accountFromSessionToken(", why: "A phone asking whether its account is approved yet: lib/dal.ts refuses accounts that are not." },
  { file: "app/api/auth/webauthn/passkeys/route.ts", kind: "other-session", holds: "getUserIdFromRequest(", why: "A person's own passkeys, from the web session or the phone's." },
  { file: "app/api/auth/webauthn/passkeys/[id]/route.ts", kind: "other-session", holds: "getUserIdFromRequest(", why: "A person's own passkey, from the web session or the phone's." },
  { file: "app/api/media/get-signed-url/route.ts", kind: "shared-check", holds: "getViewer: (request) => verifySessionFromRequest(request)", why: "GET and HEAD go through one function that asks for the session and applies the file's owner rule." },
  { file: "app/api/admin/test-accounts/remove/route.ts", kind: "shared-check", holds: "dashboardRemoveRoute(", why: "The admin page's remove form: lib/testAccounts/dashboard.ts asks lib/dal.ts for an admin session; other methods answer 405; switched off, as an address with no route." },
  { file: "app/api/admin/test-accounts/overview/route.ts", kind: "shared-check", holds: "dashboardOverviewRoute(", why: "The Testing section's overview for the phone admin: lib/testAccounts/dashboard.ts asks lib/dal.ts for an admin session; other methods answer 405; switched off, as an address with no route." },

  // ── Public on purpose ─────────────────────────────────────────────────────────────────
  { file: "app/api/health/route.ts", kind: "public", why: "Liveness for installers and uptime checks: bare, with no version, host name or error text." },
  { file: "app/api/org/profile/route.ts", kind: "public", why: "The organization's name, contact details and colors, shown before sign-in and to patients." },
  { file: "app/api/org/logo/[size]/route.ts", kind: "public", why: "The organization's logo, shown before sign-in and to patients." },
  { file: "app/api/org/legal/[kind]/route.ts", kind: "public", why: "The published legal documents, read before sign-in and by patients." },
  { file: "app/api/cli/info/route.ts", kind: "public", why: "What the command-line tool reads before it has a key: the contract number and the build, nothing else." },
  { file: "app/api/i18n/[file]/route.ts", kind: "public", why: "The interface texts of one language, the same for every reader; the sign-in page loads them before there is a session. No cookie, no database." },

  // ── Undecided ─────────────────────────────────────────────────────────────────────────
  { file: "app/api/powersync/health/route.ts", kind: "undecided", why: "undecided, see lead: the sync service's status for the admin screens, the phone's among them." },
];
