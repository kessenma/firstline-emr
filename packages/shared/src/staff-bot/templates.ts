// packages/shared/src/staff-bot/templates.ts
// What a staff Telegram notice says, at each detail level (D5 in
// docs/features/staff-bot-plan.md):
//
//   minimal   that something happened            "New message"
//   standard  + what kind, and which colleague   "New message from Dr. Amira Hassan"
//   full      the same text as the Apple push    (can include patient details)
//
// minimal and standard never use the notification's free-form body, and use
// its title only for kinds whose titles are written by us and never mention a
// patient (missions, accounts, profiles, sign-ups). That's how patient details
// stay out of Telegram unless an admin chooses "full".
import type { StaffBotDetailLevel } from "./messages";

export interface StaffBotNoticeInput {
  /** Template key: push type (e.g. "mission_updated"), else category, else notification type. */
  key: string;
  level: StaffBotDetailLevel;
  title: string;
  body: string;
  /** Display name of the colleague who caused it, if any. Staff, never a patient. */
  senderName?: string | null;
}

interface Template {
  minimal: string;
  /** Text for standard. Gets the sender's name and/or the title as allowed. */
  standard: (i: { sender?: string | null; title: string; body: string }) => string;
}

const withSender = (base: string, from: string) => (i: { sender?: string | null }) =>
  i.sender ? `${base} ${from} ${i.sender}` : base;

const titleOr = (fallback: string) => (i: { title: string }) => i.title.trim() || fallback;

const PATIENT: Template = {
  minimal: "A patient needs your attention",
  standard: (i) => (i.sender ? `Patient update from ${i.sender}` : "A patient needs your attention"),
};

const MISSION: Template = { minimal: "Mission update", standard: titleOr("Mission update") };

/** Keys whose titles are safe in standard: written by us, never about a patient. */
export const STAFF_BOT_TEMPLATES: Record<string, Template> = {
  // Categories
  internal_message: { minimal: "New message", standard: withSender("New message", "from") },
  patient_message: { minimal: "New patient message", standard: () => "New patient message" },
  patient_action: PATIENT,
  call: { minimal: "Incoming call", standard: withSender("Incoming call", "from") },
  missed_call: { minimal: "Missed call", standard: withSender("Missed call", "from") },
  // Edits of a call notice once the call is over (Phase 6)
  call_answered: { minimal: "Call answered", standard: withSender("Answered call", "from") },
  call_declined: { minimal: "Call declined", standard: withSender("Declined call", "from") },
  call_ended: { minimal: "Call ended", standard: withSender("Call ended", "from") },

  // Notification types
  message: { minimal: "New message", standard: withSender("New message", "from") },
  patient_update: PATIENT,
  specialty_no_clinicians: PATIENT,
  alert: {
    minimal: "You have a new alert",
    standard: (i) => (i.sender ? `New alert from ${i.sender}` : "You have a new alert"),
  },
  profile_update_approved: {
    minimal: "Profile update approved",
    standard: () => "Your profile update was approved",
  },
  profile_update_denied: {
    minimal: "Profile update not approved",
    standard: () => "Your profile update was not approved",
  },
  profile_update_request: {
    minimal: "A profile update needs review",
    standard: titleOr("A profile update needs review"),
  },
  new_user_signup: { minimal: "A new sign-up needs review", standard: titleOr("A new sign-up needs review") },
  system_notification: { minimal: "You have a new notification", standard: titleOr("You have a new notification") },
  // Two-factor resets that need a second administrator (two-factor recovery plan, D12)
  two_factor_reset_request: {
    minimal: "A two-factor reset needs a second administrator",
    standard: titleOr("A two-factor reset needs a second administrator"),
  },
  two_factor_reset_decided: {
    minimal: "Your two-factor reset request was answered",
    standard: titleOr("Your two-factor reset request was answered"),
  },

  // Push types (pushData.type)
  notification: PATIENT, // new case for a specialty
  account_approved: {
    minimal: "Your account has been approved",
    standard: () => "Your account has been approved. You can now use the app.",
  },
  mission_updated: MISSION,
  mission_deleted: MISSION,
  mission_member_added: MISSION,
  mission_member_removed: MISSION,
  mission_request_review: MISSION,
  admin_notification: {
    minimal: "New announcement from your admin team",
    // Admin-written, so the message itself is shown from standard up.
    standard: (i) => i.body.trim() || "New announcement from your admin team",
  },
};

const FALLBACK: Template = {
  minimal: "You have a new notification",
  standard: withSender("New notification", "from"),
};

export function renderStaffBotNotice(input: StaffBotNoticeInput): string {
  const t = STAFF_BOT_TEMPLATES[input.key] ?? FALLBACK;
  if (input.level === "minimal") return t.minimal;
  if (input.level === "standard") {
    return t.standard({ sender: input.senderName, title: input.title, body: input.body });
  }
  // full: what the Apple push says.
  const title = input.title.trim();
  const body = input.body.trim();
  if (!title) return body || t.minimal;
  if (!body || body === title) return title;
  return `${title}\n${body}`;
}

/**
 * Several notices about the same conversation folded into one Telegram
 * message, which is edited as more arrive (Phase 7). Same privacy rules as
 * renderStaffBotNotice: the body only at "full".
 */
export function renderStaffBotCoalesced(
  input: StaffBotNoticeInput & { count: number },
): string {
  const n = `${input.count} new messages`;
  if (input.level === "minimal") return n;
  if (input.level === "standard") {
    return input.senderName ? `${n}, the latest from ${input.senderName}` : n;
  }
  const title = input.title.trim();
  const body = input.body.trim();
  const head = title ? `${title}\n${n}` : n;
  return body ? `${head}. Latest: ${body}` : head;
}

/** The button under a notice. */
export const STAFF_BOT_BUTTON_LABEL = "Open";

/**
 * Notice kinds whose Apple push follows the organisation's push detail level
 * (admin Privacy Settings, `@firstline/shared/org` PushDetailLevel; the staff
 * bot's Telegram notices have their own): the ones about a patient. Below
 * "full", their push says only what the minimal/standard Telegram text says,
 * never the patient's name or the message itself.
 */
export const PUSH_FOLLOWS_DETAIL_LEVEL: ReadonlySet<string> = new Set([
  "patient_message",
  "patient_action",
  "patient_update",
  "specialty_no_clinicians",
  "notification",
]);

export const PUSH_OPEN_APP_BODY = "Open Firstline to see it.";

/** Title and body of an Apple push at the organisation's push detail level. */
export function pushNoticeContent(input: StaffBotNoticeInput): { title: string; body: string } {
  if (input.level === "full" || !PUSH_FOLLOWS_DETAIL_LEVEL.has(input.key)) {
    return { title: input.title, body: input.body };
  }
  return { title: renderStaffBotNotice(input), body: PUSH_OPEN_APP_BODY };
}
