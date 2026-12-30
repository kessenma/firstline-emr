// apps/web/lib/notifications/senderLinks.test.ts
// Moving the senders onto the catalog (docs/features/notification-taps/plan.md, Phase 1) changed
// no link but the four that 404'd on the web. Each line: the sender, the expression it wrote
// before (copied from main 955c2c00), the catalog call it makes now, both run on the same
// made-up values.
import { describe, expect, test } from "bun:test";
import { caseListNoticeId, noticeLink, noticeLinks } from "@firstline/shared/notifications";
import { CASE_NOTICE_KINDS } from "@firstline/shared/my-cases";

const patientId = "p-1";
const threadId = "t-1";
const missionId = "m-1";
const requestId = "r-1";
const email = "a+b@x.org";

type Row = { sender: string; before: string | undefined; after: string | undefined };

/** The senders whose link was fixed on purpose (it led to a page the web doesn't have). */
const FIXED = new Set([
  "lib/notification-helpers.ts notifyAdminsOfNewSignup",
  "app/api/feedback/route.ts",
  "app/api/admin/POST/update-mission/route.ts",
  "lib/notifications/profileUpdateNotifications.ts request",
]);

const ROWS: Row[] = [
  { sender: "app/api/telegram-intake-form/[token]/route.ts", before: `/patient/${patientId}`, after: noticeLink("patient.intake_form", { patientId }) },
  { sender: "utils/notifications/triageNotification.ts (default)", before: `/patient/${patientId}`, after: noticeLink("patient.intake_form", { patientId }) },
  { sender: "app/api/admin/POST/assign-mission-members/route.ts added", before: "/my-profile", after: noticeLink("mission.member_added") },
  { sender: "app/api/admin/POST/assign-mission-members/route.ts removed", before: "/my-profile", after: noticeLink("mission.member_removed") },
  { sender: "app/api/admin/POST/delete-mission/route.ts", before: "/my-profile", after: noticeLink("mission.deleted") },
  { sender: "app/api/admin/POST/review-mission-request/route.ts", before: "/my-profile", after: noticeLink("mission.join_request_reviewed") },
  { sender: "app/api/admin/POST/update-mission/route.ts", before: `/missions/${missionId}`, after: noticeLink("mission.updated") },
  { sender: "app/api/admin/POST/approve-users/route.ts", before: undefined, after: noticeLink("account.approved") },
  { sender: "app/api/feedback/route.ts", before: "/admin/user-feedback", after: noticeLink("admin.feedback") },
  { sender: "app/api/internal-messages/[id]/route.ts", before: `/messages/${threadId}`, after: noticeLink("messages.staff_message", { threadId }) },
  { sender: "app/api/patient/route.ts", before: `/patient/${patientId}`, after: noticeLink("patient.created", { patientId }) },
  { sender: "app/api/patient/care-team/route.ts conflict", before: `/patient/${patientId}`, after: noticeLink("care_team.lead_conflict", { patientId }) },
  { sender: "app/api/patient/care-team/route.ts conflict (admins)", before: `/patient/${patientId}`, after: noticeLink("care_team.lead_conflict_admin", { patientId }) },
  { sender: "app/api/patient/care-team/resolve-conflict/route.ts", before: undefined, after: noticeLink("care_team.lead_conflict_resolved") },
  { sender: "app/api/patient/care-team/lead-request/accept/route.ts", before: undefined, after: noticeLink("care_team.lead_request_accepted") },
  { sender: "app/api/patient/care-team/lead-request/decline/route.ts", before: undefined, after: noticeLink("care_team.lead_request_declined") },
  { sender: "app/api/telegram-thread/link-patient/route.ts", before: `/patient/${patientId}`, after: noticeLink("patient.telegram_linked", { patientId }) },
  { sender: "app/api/notifications/specialty-no-doctors/route.ts", before: `/patient/${patientId}`, after: noticeLink("patient.specialty_no_doctors", { patientId }) },
  { sender: "app/api/notifications/route.ts (patient)", before: `/patient/${patientId}`, after: noticeLink("patient.specialty_case", { patientId }) },
  { sender: "app/api/notifications/route.ts (no patient)", before: undefined, after: noticeLink("patient.specialty_case", { patientId: undefined }) },
  { sender: "app/api/notifications/admin/route.ts (Telegram target)", before: "/messages/admin-notifications", after: noticeLink("admin.announcement") },
  { sender: "lib/notifications/patientMessageNotices.ts (Telegram target, patient)", before: `/patient/${patientId}`, after: noticeLink("patient.telegram_message", { patientId }) },
  { sender: "lib/notifications/patientMessageNotices.ts (Telegram target, no patient)", before: "/patient-dashboard", after: noticeLink("patient.telegram_message", { patientId: null }) },
  { sender: "lib/NotificationService.ts (Telegram target, patient)", before: `/patient/${patientId}`, after: noticeLinks.patient(patientId) },
  { sender: "lib/NotificationService.ts (Telegram target, none)", before: "/notifications", after: noticeLinks.notifications() },
  { sender: "lib/demo/seed.ts", before: `/patient/${patientId}`, after: noticeLinks.patient(patientId) },
  { sender: "lib/calls.ts", before: "/messages", after: noticeLink("calls.missed") },
  ...CASE_NOTICE_KINDS.map((k) => ({ sender: `lib/my-cases/notices.ts ${k}`, before: "/my-cases", after: noticeLink(caseListNoticeId(k)) })),
  ...(["request_asked", "request_told_again", "request_passed_up", "request_taken", "request_given_back", "request_given_to", "request_closed", "request_withdrawn"] as const).map(
    (k) => ({ sender: `lib/anesthesia/round2Notices.ts ${k}`, before: "/my-cases", after: noticeLink(`anesthesia.${k}`) }),
  ),
  { sender: "lib/anesthesia/leadNotice.ts (mission)", before: `/anesthesia-settings/${missionId}`, after: noticeLink("anesthesia.lead_marked", { missionId }) },
  { sender: "lib/anesthesia/leadNotice.ts (org)", before: "/anesthesia-settings/org", after: noticeLink("anesthesia.lead_marked", { missionId: null }) },
  { sender: "lib/anesthesia/round2Notices.ts list_changed", before: "/admin?section=beta-features", after: noticeLink("anesthesia.list_changed") },
  { sender: "lib/anesthesia/round2Notices.ts request_nobody_told", before: "/my-cases", after: noticeLink("anesthesia.request_nobody_told") },
  { sender: "lib/cli/notices.ts expiry", before: "/admin", after: noticeLink("admin.cli_key_expiry") },
  { sender: "lib/cli/notices.ts hand-over", before: "/admin", after: noticeLink("admin.fhir_handover") },
  { sender: "lib/fhir/jobs/service.ts", before: "/admin", after: noticeLink("admin.fhir_import_finished") },
  { sender: "lib/fhir/autosend/tick.ts", before: "/admin", after: noticeLink("admin.autosend_stuck") },
  { sender: "lib/push/runtime.ts", before: "/admin", after: noticeLink("admin.push_problem") },
  { sender: "lib/rx-cancellation.ts", before: `/patient/${patientId}?section=medications`, after: noticeLink("patient.prescription_cancelled", { patientId }) },
  { sender: "lib/twoFactorResetPolicy.ts request", before: `/admin?section=password-reset&email=${encodeURIComponent(email)}`, after: noticeLink("admin.two_factor_reset_request", { email }) },
  { sender: "lib/twoFactorResetPolicy.ts decided", before: `/admin?section=password-reset&email=${encodeURIComponent(email)}`, after: noticeLink("admin.two_factor_reset_decided", { email }) },
  { sender: "lib/twoFactorResetPolicy.ts policy", before: "/admin?section=organization-profile", after: noticeLink("admin.two_factor_policy_changed") },
  { sender: "lib/setUpAgain.ts", before: "/my-profile?twoFactor=again", after: noticeLink("account.two_factor_again") },
  { sender: "lib/staff-bot/admin.ts", before: "/my-profile", after: noticeLink("account.telegram_remind") },
  { sender: "lib/staff-bot/linking.ts connected", before: "/my-profile", after: noticeLink("account.telegram_connected") },
  { sender: "lib/staff-bot/linking.ts disconnected", before: "/my-profile", after: noticeLink("account.telegram_disconnected") },
  { sender: "lib/confirmations/signIn.ts (recordInApp)", before: "/my-profile", after: noticeLink("account.sign_in_denied") },
  { sender: "lib/notifications/profileUpdateNotifications.ts approved", before: "/my-profile", after: noticeLink("account.profile_update_approved") },
  { sender: "lib/notifications/profileUpdateNotifications.ts denied", before: "/my-profile", after: noticeLink("account.profile_update_denied") },
  {
    sender: "lib/notifications/profileUpdateNotifications.ts request",
    before: `/admin-dashboard?section=profileUpdateRequests&requestId=${requestId}`,
    after: noticeLink("admin.profile_update_request"),
  },
  { sender: "lib/notification-helpers.ts notifyAdminsOfNewSignup", before: "/admin/new-signups", after: noticeLink("admin.new_signup") },
];

describe("each sender's link, before and after the catalog", () => {
  test("unchanged, byte for byte, except the fixed ones", () => {
    const changed = ROWS.filter((r) => r.before !== r.after && !FIXED.has(r.sender));
    expect(changed).toEqual([]);
  });

  test("the fixed ones changed, to these", () => {
    const fixed = Object.fromEntries(ROWS.filter((r) => FIXED.has(r.sender)).map((r) => [r.sender, [r.before, r.after]]));
    expect(fixed).toEqual({
      "lib/notification-helpers.ts notifyAdminsOfNewSignup": ["/admin/new-signups", "/admin?section=new-signups"],
      "app/api/feedback/route.ts": ["/admin/user-feedback", "/admin?section=user-feedback"],
      "app/api/admin/POST/update-mission/route.ts": [`/missions/${missionId}`, "/my-profile"],
      "lib/notifications/profileUpdateNotifications.ts request": [
        `/admin-dashboard?section=profileUpdateRequests&requestId=${requestId}`,
        "/admin?section=profile-update-requests",
      ],
    });
  });
});
