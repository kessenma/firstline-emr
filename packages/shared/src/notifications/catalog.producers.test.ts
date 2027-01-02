// packages/shared/src/notifications/catalog.producers.test.ts
// Every live sender of the notifications audit maps to one catalog kind.
//
// The fixture is the audit's list (docs/audits/notifications/producers.json on the
// notification-audit branch, origin/main 1dc37bee): file:line, trigger and row type as the audit
// wrote them, and the catalog kind each one sends. The audit's 7 demo seed rows are left out
// (demo samples come from the catalog later, plan D10). A sender that sends one of several kinds
// (approve or deny) has one line per kind, marked `variant`. Line numbers are the audit's; main
// has moved since.
import { describe, expect, test } from 'bun:test';
import { NOTICE_KIND_IDS, NOTICE_KINDS, type NoticeKindId } from './catalog';

interface AuditProducer {
  /** producers.json index. */
  n: number;
  at: string;
  trigger: string;
  /** producers.json rowType ("(none)" when nothing lands in `notifications`). */
  rowType: string;
  variant?: string;
  kind: NoticeKindId;
}

const AUDIT_LIVE_PRODUCER_COUNT = 68;

const AUDIT_PRODUCERS: AuditProducer[] = [
  { n: 0, at: 'app/api/auth/signup/route.ts:294', trigger: 'new user signs up', rowType: 'new_user_signup', kind: 'admin.new_signup' },
  { n: 1, at: 'app/api/profile-update-requests/route.ts:164', trigger: 'user requests a profile field change', rowType: 'profile_update_request', kind: 'admin.profile_update_request' },
  { n: 2, at: 'app/api/admin/profile-update-requests/[requestId]/route.ts:241', trigger: 'admin approves/denies a profile change', rowType: 'profile_update_approved', variant: 'approved', kind: 'account.profile_update_approved' },
  { n: 2, at: 'app/api/admin/profile-update-requests/[requestId]/route.ts:241', trigger: 'admin approves/denies a profile change', rowType: 'profile_update_denied', variant: 'denied', kind: 'account.profile_update_denied' },
  { n: 3, at: 'app/api/admin/POST/approve-users/route.ts:87', trigger: 'admin approves account(s)', rowType: 'system_notification', kind: 'account.approved' },
  { n: 4, at: 'app/api/admin/POST/review-mission-request/route.ts:146', trigger: 'admin approves/denies a mission join request', rowType: 'system_notification', kind: 'mission.join_request_reviewed' },
  { n: 5, at: 'app/api/admin/POST/assign-mission-members/route.ts:120', trigger: 'admin adds/removes users to/from a mission', rowType: 'system_notification', variant: 'added', kind: 'mission.member_added' },
  { n: 5, at: 'app/api/admin/POST/assign-mission-members/route.ts:120', trigger: 'admin adds/removes users to/from a mission', rowType: 'system_notification', variant: 'removed', kind: 'mission.member_removed' },
  { n: 6, at: 'app/api/admin/POST/update-mission/route.ts:205', trigger: 'admin edits a mission', rowType: 'alert', kind: 'mission.updated' },
  { n: 7, at: 'app/api/admin/POST/delete-mission/route.ts:133', trigger: 'admin deletes a mission', rowType: 'system_notification', kind: 'mission.deleted' },
  { n: 8, at: 'app/api/feedback/route.ts:231', trigger: 'user submits feedback', rowType: 'alert', kind: 'admin.feedback' },
  { n: 9, at: 'app/api/patient/route.ts:325', trigger: 'patient created (web/phone)', rowType: 'patient_update', kind: 'patient.created' },
  { n: 10, at: 'app/api/telegram-intake-form/[token]/route.ts:401', trigger: 'patient submits Telegram intake form', rowType: 'alert', kind: 'patient.intake_form' },
  { n: 11, at: 'app/api/telegram-thread/link-patient/route.ts:122', trigger: 'patient redeems Telegram link code (Go bot -> web)', rowType: 'message', kind: 'patient.telegram_linked' },
  { n: 12, at: 'app/api/notifications/route.ts:128', trigger: 'new case for a specialty', rowType: 'alert', kind: 'patient.specialty_case' },
  { n: 13, at: 'app/api/notifications/specialty-no-doctors/route.ts:42', trigger: 'specialty assigned that has no clinicians', rowType: 'specialty_no_clinicians', kind: 'patient.specialty_no_doctors' },
  { n: 14, at: 'lib/rx-cancellation.ts:201', trigger: 'prescription cancelled', rowType: 'patient_update', kind: 'patient.prescription_cancelled' },
  { n: 15, at: 'app/api/patient/care-team/route.ts:277', trigger: 'care-team lead conflict detected', rowType: 'alert', kind: 'care_team.lead_conflict' },
  { n: 16, at: 'app/api/patient/care-team/route.ts:295', trigger: 'care-team lead conflict detected (admin copy)', rowType: 'alert', kind: 'care_team.lead_conflict_admin' },
  { n: 17, at: 'app/api/patient/care-team/route.ts:335', trigger: "someone adds a user to a patient's care team", rowType: 'patient_update', kind: 'case_list.care_team_added' },
  { n: 18, at: 'app/api/patient/care-team/resolve-conflict/route.ts:130', trigger: 'admin resolves lead conflict', rowType: 'alert', kind: 'care_team.lead_conflict_resolved' },
  { n: 19, at: 'app/api/patient/care-team/lead-request/accept/route.ts:102', trigger: 'lead request accepted', rowType: 'alert', kind: 'care_team.lead_request_accepted' },
  { n: 20, at: 'app/api/patient/care-team/lead-request/decline/route.ts:80', trigger: 'lead request declined', rowType: 'alert', kind: 'care_team.lead_request_declined' },
  { n: 21, at: 'app/api/internal-messages/[id]/route.ts:224', trigger: 'staff chat message sent', rowType: 'message', kind: 'messages.staff_message' },
  { n: 22, at: 'app/api/calls/[id]/end/route.ts:184', trigger: 'call ends while callees still ringing', rowType: 'missed_call', kind: 'call.missed' },
  { n: 23, at: 'app/api/user/recovery-codes/route.ts:32', trigger: 'backup-code window in its last day', rowType: 'system_notification', kind: 'account.two_factor_again' },
  { n: 24, at: 'lib/twoFactorResetPolicy.ts:321', trigger: 'admin asks for a 2FA reset (two_admins policy)', rowType: 'system_notification', kind: 'admin.two_factor_reset_request' },
  { n: 25, at: 'lib/twoFactorResetPolicy.ts:413', trigger: 'second admin approves/declines a 2FA reset request', rowType: 'system_notification', kind: 'admin.two_factor_reset_decided' },
  { n: 26, at: 'lib/twoFactorResetPolicy.ts:536', trigger: 'admin changes 2FA reset policy', rowType: 'system_notification', kind: 'admin.two_factor_policy_changed' },
  { n: 27, at: 'lib/staff-bot/admin.ts:302', trigger: "admin runs staff-bot 'remind' action", rowType: 'system_notification', kind: 'account.telegram_remind' },
  { n: 28, at: 'lib/staff-bot/linking.ts:341', trigger: 'Telegram connected to staff bot', rowType: 'system_notification', kind: 'account.telegram_connected' },
  { n: 29, at: 'lib/staff-bot/linking.ts:399', trigger: '/stop sent in Telegram (unlinked)', rowType: 'system_notification', kind: 'account.telegram_disconnected' },
  { n: 30, at: 'lib/confirmations/signIn.ts:311', trigger: "sign-in denied in Telegram ('Not me')", rowType: 'system_notification', kind: 'account.sign_in_denied' },
  { n: 31, at: 'lib/cli/notices.ts:116', trigger: 'command-line key expires soon / expired', rowType: 'system_notification', kind: 'admin.cli_key_expiry' },
  { n: 32, at: 'lib/cli/notices.ts:208', trigger: 'FHIR import/pull handed over for confirmation', rowType: 'system_notification', kind: 'admin.fhir_handover' },
  { n: 33, at: 'lib/fhir/jobs/service.ts:347', trigger: 'FHIR file import finished', rowType: 'system_notification', kind: 'admin.fhir_import_finished' },
  { n: 34, at: 'lib/fhir/autosend/tick.ts:377', trigger: 'OpenEMR auto-send stuck', rowType: 'system_notification', kind: 'admin.autosend_stuck' },
  { n: 35, at: 'lib/my-cases/cases.ts:280', trigger: 'planner/clinician asks to be on a case (planCase)', rowType: 'patient_update', kind: 'case_list.asked' },
  { n: 36, at: 'lib/my-cases/cases.ts:326', trigger: 'case moved (patchCase)', rowType: 'patient_update', kind: 'case_list.moved' },
  { n: 37, at: 'lib/my-cases/cases.ts:374', trigger: 'case cancelled', rowType: 'patient_update', kind: 'case_list.cancelled' },
  { n: 38, at: 'lib/my-cases/cases.ts:552', trigger: 'assign: someone asks onto a case', rowType: 'patient_update', kind: 'case_list.asked' },
  { n: 39, at: 'lib/my-cases/cases.ts:562', trigger: 'assign: user put on a case', rowType: 'patient_update', kind: 'case_list.put_on' },
  { n: 40, at: 'lib/my-cases/cases.ts:608', trigger: 'removeAssignment: user taken off', rowType: 'patient_update', kind: 'case_list.taken_off' },
  { n: 41, at: 'lib/my-cases/cases.ts:618', trigger: 'removeAssignment: user left a case', rowType: 'patient_update', kind: 'case_list.left' },
  { n: 42, at: 'lib/my-cases/roomTeams.ts:297', trigger: 'user put on a room team (afterFill)', rowType: 'patient_update', kind: 'case_list.put_on' },
  { n: 43, at: 'lib/my-cases/settings.ts:142', trigger: 'setting turned on puts user on cases (tellTurnedOn)', rowType: 'patient_update', kind: 'case_list.put_on' },
  { n: 44, at: 'lib/my-cases/drafts.ts:504', trigger: 'day list published', rowType: 'patient_update', kind: 'case_list.published' },
  { n: 45, at: 'lib/my-cases/calls.ts:127', trigger: "call for cover sent ('Can you take this?')", rowType: 'patient_update', kind: 'case_list.call' },
  { n: 46, at: 'lib/my-cases/calls.ts:234', trigger: 'answering a call already filled', rowType: 'patient_update', kind: 'case_list.call_already_taken' },
  { n: 47, at: 'lib/my-cases/calls.ts:246', trigger: 'call answered/place taken', rowType: 'patient_update', kind: 'case_list.call_taken' },
  { n: 48, at: 'lib/my-cases/calls.ts:256', trigger: 'call answered -> planners told', rowType: 'patient_update', kind: 'case_list.asked' },
  { n: 49, at: 'lib/my-cases/filledCalls.ts:72', trigger: 'place filled -> tell callers', rowType: 'patient_update', kind: 'case_list.call_taken' },
  { n: 50, at: 'lib/my-cases/sweep.ts:41', trigger: 'sweep: unpublished draft reminder', rowType: 'patient_update', kind: 'case_list.draft_unpublished' },
  { n: 51, at: 'lib/my-cases/sweep.ts:87', trigger: 'sweep: no list for tomorrow', rowType: 'patient_update', kind: 'case_list.no_list_tomorrow' },
  { n: 52, at: 'lib/my-cases/sweep.ts:124', trigger: 'sweep: mission starts soon', rowType: 'patient_update', kind: 'case_list.before_arrival' },
  { n: 53, at: 'lib/anesthesia/leadNotice.ts:60', trigger: 'user marked anesthesia lead', rowType: 'patient_update', kind: 'anesthesia.lead_marked' },
  { n: 54, at: 'lib/anesthesia/requests.ts:446', trigger: 'anesthesia requested', rowType: 'patient_update', kind: 'anesthesia.request_asked' },
  { n: 55, at: 'lib/anesthesia/requests.ts:461', trigger: "'now' anesthesia request reached nobody", rowType: 'patient_update', kind: 'anesthesia.request_nobody_told' },
  { n: 56, at: 'lib/anesthesia/requests.ts:584', trigger: 'request taken / given back / given to / withdrawn / closed (moveRequest)', rowType: 'patient_update', variant: 'taken', kind: 'anesthesia.request_taken' },
  { n: 56, at: 'lib/anesthesia/requests.ts:584', trigger: 'request taken / given back / given to / withdrawn / closed (moveRequest)', rowType: 'patient_update', variant: 'given back', kind: 'anesthesia.request_given_back' },
  { n: 56, at: 'lib/anesthesia/requests.ts:584', trigger: 'request taken / given back / given to / withdrawn / closed (moveRequest)', rowType: 'patient_update', variant: 'given to', kind: 'anesthesia.request_given_to' },
  { n: 56, at: 'lib/anesthesia/requests.ts:584', trigger: 'request taken / given back / given to / withdrawn / closed (moveRequest)', rowType: 'patient_update', variant: 'withdrawn', kind: 'anesthesia.request_withdrawn' },
  { n: 56, at: 'lib/anesthesia/requests.ts:584', trigger: 'request taken / given back / given to / withdrawn / closed (moveRequest)', rowType: 'patient_update', variant: 'closed', kind: 'anesthesia.request_closed' },
  { n: 57, at: 'lib/anesthesia/requests.ts:673', trigger: 'case closes an open anesthesia request', rowType: 'patient_update', kind: 'anesthesia.request_closed' },
  { n: 58, at: 'lib/anesthesia/requests.ts:722', trigger: "sweep: 'now' request still not taken -> told again", rowType: 'patient_update', kind: 'anesthesia.request_told_again' },
  { n: 59, at: 'lib/anesthesia/requests.ts:730', trigger: 'sweep: request passed up / still open', rowType: 'patient_update', kind: 'anesthesia.request_passed_up' },
  { n: 60, at: 'lib/anesthesia/round2Notices.ts:162', trigger: 'anesthesia drug list / case templates changed', rowType: 'system_notification', kind: 'anesthesia.list_changed' },
  { n: 61, at: 'app/api/notifications/admin/route.ts:88', trigger: 'admin broadcasts announcement/alert/reminder', rowType: '(none)', kind: 'admin.announcement' },
  { n: 62, at: 'app/api/telegram-thread/[telegramChatId]/save-message/route.ts:147', trigger: 'patient sends a Telegram message', rowType: '(none)', kind: 'patient.telegram_message' },
  { n: 63, at: 'app/api/calls/route.ts:163', trigger: 'staff call initiated', rowType: '(none)', kind: 'call.ringing' },
  { n: 64, at: 'app/api/calls/[id]/accept/route.ts:108', trigger: 'call accepted elsewhere -> stop other rings', rowType: '(none)', kind: 'call.stopped' },
  { n: 65, at: 'app/api/calls/[id]/end/route.ts:170', trigger: 'call ended -> stop rings', rowType: '(none)', kind: 'call.stopped' },
  { n: 66, at: 'app/api/admin/push-devices/[id]/test/route.ts:79', trigger: 'admin sends test push to a device', rowType: '(none)', kind: 'push.test' },
  { n: 67, at: 'app/api/admin/POST/notifications/route.ts:56', trigger: 'admin API creates an arbitrary notification', rowType: 'any enum value (default message)', kind: 'admin.custom' },
];

/** Kinds main sends that the audit (1dc37bee) did not list, with where they are. */
const KINDS_NEWER_THAN_AUDIT: { kind: NoticeKindId; at: string }[] = [
  { kind: 'admin.push_problem', at: 'apps/web/lib/push/runtime.ts (push gateway, merged after the audit)' },
  { kind: 'admin.medgemma_waited', at: 'apps/web/lib/medgemma/batchGate.ts (MedGemma, after the audit)' },
];

describe('the audit senders and the catalog', () => {
  test('every live sender of the audit is in the fixture', () => {
    const indexes = new Set(AUDIT_PRODUCERS.map((p) => p.n));
    expect(indexes.size).toBe(AUDIT_LIVE_PRODUCER_COUNT);
    for (let n = 0; n < AUDIT_LIVE_PRODUCER_COUNT; n++) expect(indexes.has(n)).toBe(true);
  });

  test('each fixture line maps to exactly one kind that exists', () => {
    for (const p of AUDIT_PRODUCERS) expect(NOTICE_KINDS[p.kind]).toBeDefined();
    // One sender line (with its variant) never names two kinds.
    const seen = new Map<string, NoticeKindId>();
    for (const p of AUDIT_PRODUCERS) {
      const key = `${p.n}/${p.variant ?? ''}`;
      expect(seen.has(key)).toBe(false);
      seen.set(key, p.kind);
    }
    // Senders split into variants mark every line.
    const counts = new Map<number, number>();
    for (const p of AUDIT_PRODUCERS) counts.set(p.n, (counts.get(p.n) ?? 0) + 1);
    for (const p of AUDIT_PRODUCERS) if ((counts.get(p.n) ?? 0) > 1) expect(p.variant).toBeTruthy();
  });

  test("each sender's row type is its kind's row type", () => {
    for (const p of AUDIT_PRODUCERS) {
      const k = NOTICE_KINDS[p.kind];
      if (p.rowType === '(none)') expect(k.store).not.toBe('notifications');
      else if (p.rowType.startsWith('any enum value')) expect(k.rowType).toBe('message');
      else expect([p.kind, k.rowType]).toEqual([p.kind, p.rowType as typeof k.rowType]);
    }
  });

  test('every kind is sent by an audit sender or listed as newer than the audit', () => {
    const used = new Set<NoticeKindId>(AUDIT_PRODUCERS.map((p) => p.kind));
    for (const k of KINDS_NEWER_THAN_AUDIT) used.add(k.kind);
    expect(NOTICE_KIND_IDS.filter((id) => !used.has(id))).toEqual([]);
  });
});
