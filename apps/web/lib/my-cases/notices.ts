// lib/my-cases/notices.ts
// My cases notices (contract: Notices; D6, D10, D16, D17). In-app always; push and the staff bot
// by each person's settings (category `case_list`, user_settings.notify_case_list, quiet
// hours). Patients by initials only. The person who made a change is never told about it. A
// notice that fails is logged and never undoes the change it reports.
import { caseListNoticeId, noticeLink, noticePushType } from "@firstline/shared/notifications";
import { eq } from "drizzle-orm";
import { CASE_LIST_CATEGORY, dayLabel, initialsOf, type CaseNoticeKind } from "@firstline/shared/my-cases";
import { db } from "@/db";
import { patients } from "@/db/schema";
import { notificationService } from "@/lib/NotificationService";
import { errorSummary } from "@/lib/errorSummary";

export interface CaseNotice {
  kind: CaseNoticeKind;
  to: readonly (string | null | undefined)[];
  /** The person who caused it: left out of `to`, named as the sender. */
  actorId?: string | null;
  message: string;
  missionId: string | null;
  day?: string | null;
  patientId?: string | null;
  /** The thing the notice is about, kept as the notification's source (default: the actor). */
  sourceId?: string | null;
}

export const TITLES: Record<CaseNoticeKind, string> = {
  put_on: "Put on a case",
  taken_off: "Taken off a case",
  moved: "Case moved",
  cancelled: "Case cancelled",
  published: "List published",
  asked: "Asked to be on a case",
  left: "Left a case",
  call: "Can you take this?",
  call_taken: "Place taken",
  care_team_added: "Added to a care team",
  draft_unpublished: "List not published",
  no_list_tomorrow: "No list for tomorrow",
  before_arrival: "Mission starts soon",
  call_already_taken: "Place already taken",
};

/** Sends one notice; answers how many people it went to (0 when nobody is left or it failed). */
export async function sendCaseNotice(n: CaseNotice): Promise<number> {
  const to = [...new Set(n.to.filter((x): x is string => !!x && x !== n.actorId))];
  if (to.length === 0) return 0;
  try {
    await notificationService.send({
      type: "patient_update",
      category: CASE_LIST_CATEGORY,
      notice: caseListNoticeId(n.kind),
      title: TITLES[n.kind],
      message: n.message,
      recipientIds: to,
      ...(n.patientId ? { patientId: n.patientId } : {}),
      redirectTo: noticeLink(caseListNoticeId(n.kind)),
      ...(n.sourceId ?? n.actorId ? { sourceId: (n.sourceId ?? n.actorId)! } : {}),
      ...(n.actorId ? { senderId: n.actorId } : {}),
      pushData: { type: noticePushType(caseListNoticeId(n.kind)), kind: n.kind, missionId: n.missionId ?? "org", ...(n.day ? { day: n.day } : {}) },
    });
    return to.length;
  } catch (error) {
    console.error(`[my-cases][notice ${n.kind}] failed:`, errorSummary(error));
    return 0;
  }
}

// ── Texts (contract: Notices) ──────────────────────────────────────────────────────────────

const roomPart = (room: string | null | undefined) => room || "no room yet";
const dayPart = (day: string | null | undefined) => (day ? dayLabel(day) : "no day yet");
const GAP_WORD = { surgeon: "A surgeon", assistant: "An assistant", anesthesia: "Anesthesia" } as const;

export const noticeText = {
  putOn: (actor: string, day: string | null, room: string | null, operation: string, initials: string) =>
    `${actor} put you on a case: ${dayPart(day)}, ${roomPart(room)}, ${operation} (${initials}).`,
  takenOff: (actor: string, day: string | null, operation: string, initials: string) =>
    `${actor} took you off a case: ${dayPart(day)}, ${operation} (${initials}).`,
  moved: (operation: string, initials: string, day: string | null, room: string | null) =>
    `Your case ${operation} (${initials}) moved to ${dayPart(day)}, ${roomPart(room)}.`,
  cancelled: (actor: string, operation: string, initials: string, day: string | null, reason: string) =>
    `${actor} cancelled ${operation} (${initials}), ${dayPart(day)}: ${reason}.`,
  published: (actor: string, days: readonly string[], lines: readonly string[]) =>
    `${actor} published the list for ${days.map(dayLabel).join(", ")}. Your cases: ${lines.join("; ")}.`,
  asked: (actor: string, operation: string, initials: string, day: string | null) =>
    `${actor} asked to be on ${operation} (${initials}), ${dayPart(day)}.`,
  left: (actor: string, operation: string, initials: string, day: string | null) =>
    `${actor} took themselves off ${operation} (${initials}), ${dayPart(day)}.`,
  call: (gap: keyof typeof GAP_WORD, day: string | null, room: string | null, operation: string, initials: string) =>
    `Can you take this? ${GAP_WORD[gap]} needed: ${dayPart(day)}, ${roomPart(room)}, ${operation} (${initials}).`,
  callTaken: (actor: string, gap: keyof typeof GAP_WORD, operation: string, initials: string) =>
    `${actor} took the ${gap} place on ${operation} (${initials}).`,
  careTeamAdded: (actor: string, initials: string, role: string) =>
    `${actor} added you to the care team of ${initials} as ${role}.`,
  draftUnpublished: (day: string) => `Your list for ${dayLabel(day)} isn't published yet.`,
  noListTomorrow: (day: string, mission: string) => `Tomorrow (${dayLabel(day)}) has no published list yet for ${mission}.`,
  beforeArrival: (mission: string, n: number) =>
    `${mission} starts in 3 days and ${n} cleared ${n === 1 ? "patient has" : "patients have"} no case.`,
  // Round 2 (contract: Round 2).
  putOnTeam: (actor: string, room: string, day: string, n: number) =>
    `${actor} put you on the ${room} team for ${dayLabel(day)}: ${n} ${n === 1 ? "case" : "cases"}.`,
  callAlreadyTaken: (gap: keyof typeof GAP_WORD, operation: string, initials: string, day: string | null) =>
    `Someone else took the ${gap} place on ${operation} (${initials}), ${dayPart(day)}, before your answer arrived.`,
};

const CARE_TEAM_ROLE_WORDS: Record<string, string> = {
  surgeon: "surgeon",
  assistant: "assistant",
  consulting: "consultant",
  triage: "triage",
  coordinator: "coordinator",
};

/** D6, F2: someone else put this person on a patient's care team. */
export async function tellCareTeamAdded(
  patientId: string,
  userId: string,
  role: string,
  actor: { userId: string; firstName?: string; lastName?: string; email?: string },
): Promise<void> {
  try {
    const [p] = await db
      .select({ firstName: patients.firstName, lastName: patients.lastName })
      .from(patients)
      .where(eq(patients.id, patientId))
      .limit(1);
    if (!p) return;
    const name = [actor.firstName, actor.lastName].filter(Boolean).join(" ").trim() || "Someone";
    await sendCaseNotice({
      kind: "care_team_added",
      to: [userId],
      actorId: actor.userId,
      message: noticeText.careTeamAdded(name, initialsOf(p.firstName, p.lastName), CARE_TEAM_ROLE_WORDS[role] ?? role),
      missionId: null,
      patientId,
    });
  } catch (error) {
    console.error("[my-cases][care team notice] failed:", errorSummary(error));
  }
}
