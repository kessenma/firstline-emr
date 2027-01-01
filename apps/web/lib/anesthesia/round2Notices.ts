// lib/anesthesia/round2Notices.ts
// The notices of the anesthesia record's second round, and every sentence they send
// (docs/features/anesthesia/round-2/contract.md, Notices). ALL of the round's notice texts are
// in this file.
//
// Rules the texts keep:
//   - No notice names a diagnosis or a drug. A request's reason is the label from the list;
//     what a person typed under "Other" is never sent.
//   - A patient is named by initials, as My cases' notices name them.
//   - A lead is never called a kind of account.
//
// Sent through the notification service that exists, in My cases' category (`case_list`), so
// each person's own switch for case-list notices and their quiet hours apply; there is no new
// user setting. A notice that fails is logged and never undoes the change it reports.
//
// Demo servers: a notice about a patient reaches only the accounts of that patient's space
// (lib/demo/notificationSpace.ts, asked by the service itself). A notice about no patient is
// kept to the caller's space here (`inSpace`).
import { noticeLink, noticePushType } from "@firstline/shared/notifications";
import { and, eq, gt, inArray, isNull } from "drizzle-orm";
import { LEAD_IN_SENTENCE, REQUEST_REASON_LABELS, REQUEST_TOLD_AGAIN_MINUTES, type RequestReason, type RequestUrgency } from "@firstline/shared/anesthesia";
import { CASE_LIST_CATEGORY } from "@firstline/shared/my-cases";
import { db } from "@/db";
import { notifications, users } from "@/db/schema";
import { isDemo } from "@/lib/demo/config";
import { errorSummary } from "@/lib/errorSummary";
import { notificationService } from "@/lib/NotificationService";

/** The marker's word inside a sentence ("head of anesthesia"), read from the labels file by the rules file. */
const LEAD = LEAD_IN_SENTENCE;

const when = (urgency: RequestUrgency) => (urgency === "now" ? "now" : "later");
/** The reason as the list words it. Never what was typed under "Other". */
const reasonWord = (reason: RequestReason) => REQUEST_REASON_LABELS[reason] ?? REQUEST_REASON_LABELS.other;

export const ROUND2_NOTICE_TITLES = {
  request_asked: "Anesthesia asked for",
  request_nobody_told: "A request for anesthesia reached nobody",
  request_told_again: "Request for anesthesia not taken",
  request_passed_up: "Your request was passed up",
  request_taken: "Request taken",
  request_given_back: "Request given back",
  request_given_to: "A request for anesthesia for you",
  request_closed: "Request closed",
  request_withdrawn: "Request withdrawn",
  lead_marked: `You are a ${LEAD}`,
  list_changed: "An anesthesia list was changed",
} as const;

export type Round2NoticeKind = keyof typeof ROUND2_NOTICE_TITLES;

export const round2NoticeText = {
  requestAsked: (asker: string, initials: string, reason: RequestReason, urgency: RequestUrgency) =>
    `${asker} asked for anesthesia (${initials}): ${reasonWord(reason)}, ${when(urgency)}.`,
  requestNobodyTold: (asker: string, initials: string, mission: string) =>
    `${asker} asked for anesthesia (${initials}) on ${mission}, now. Nobody could be told: it has no anesthesia staff and no ${LEAD}.`,
  requestToldAgain: (asker: string, initials: string, reason: RequestReason) =>
    `Not taken after ${REQUEST_TOLD_AGAIN_MINUTES} minutes: ${asker} asked for anesthesia (${initials}): ${reasonWord(reason)}.`,
  requestPassedUp: (initials: string) =>
    `Nobody has taken your request for anesthesia (${initials}) yet. The ${LEAD} and the planners were told again.`,
  requestStillOpen: (initials: string) =>
    `Nobody has taken your request for anesthesia (${initials}) yet. There was nobody to tell again.`,
  requestTaken: (taker: string, initials: string) => `${taker} took your request for anesthesia (${initials}).`,
  requestGivenBack: (holder: string, initials: string) =>
    `${holder} gave back your request for anesthesia (${initials}). It is open again.`,
  requestGivenTo: (by: string, initials: string, reason: RequestReason, urgency: RequestUrgency) =>
    `${by} gave you a request for anesthesia (${initials}): ${reasonWord(reason)}, ${when(urgency)}.`,
  requestGivenToAsker: (by: string, holder: string, initials: string) =>
    `${by} gave your request for anesthesia (${initials}) to ${holder}.`,
  requestClosed: (by: string, initials: string) => `${by} closed your request for anesthesia (${initials}).`,
  requestClosedByCase: (initials: string) => `Your request for anesthesia (${initials}) is closed: a case was made.`,
  requestWithdrawn: (by: string, initials: string) => `${by} withdrew the request for anesthesia (${initials}).`,
  /**
   * `address` is the page's full address on the web. A phone shows the sentence as it is and
   * has no page of its own yet, so the sentence says where the settings are.
   */
  leadMarked: (by: string, mission: string, address?: string | null) =>
    `${by} marked you as ${LEAD} for ${mission}. Its Anesthesia settings are yours to set, on the web${address ? `: ${address}` : " (Theatre list, Anesthesia settings)."}`,
  listChanged: (name: string, list: "drug_list" | "case_templates") =>
    `${name} changed ${list === "drug_list" ? "the drug list" : "the case templates"} as ${LEAD}. The list's history shows what changed.`,
};

/** On a demo: the recipients whose space is `space`. Any other server: everyone given. */
export async function inSpace(recipientIds: readonly string[], space: string | null): Promise<string[]> {
  if (recipientIds.length === 0 || !(await isDemo())) return [...recipientIds];
  const there = await db
    .select({ id: users.id })
    .from(users)
    .where(and(inArray(users.id, [...new Set(recipientIds)]), space ? eq(users.demoSpace, space) : isNull(users.demoSpace)));
  const keep = new Set(there.map((u) => u.id));
  return recipientIds.filter((id) => keep.has(id));
}

export interface Round2Notice {
  kind: Round2NoticeKind;
  to: readonly (string | null | undefined)[];
  /** The person who caused it: left out of `to`, named as the sender. */
  actorId?: string | null;
  message: string;
  missionId: string | null;
  /** The demo space the notice belongs to (the patient's, or the caller's). */
  space: string | null;
  patientId?: string | null;
  /** What the notice is about, kept as its source (a request's id, a marker's id). */
  sourceId?: string | null;
}

/** Sends one notice; answers how many people it went to (0 when nobody is left or it failed). */
export async function sendRound2Notice(n: Round2Notice): Promise<number> {
  try {
    const wanted = [...new Set(n.to.filter((x): x is string => !!x && x !== n.actorId))];
    const to = await inSpace(wanted, n.space);
    if (to.length === 0) return 0;
    const result = await notificationService.send({
      type: "patient_update",
      category: CASE_LIST_CATEGORY,
      notice: `anesthesia.${n.kind}`,
      title: ROUND2_NOTICE_TITLES[n.kind],
      message: n.message,
      recipientIds: to,
      ...(n.patientId ? { patientId: n.patientId } : {}),
      redirectTo: noticeLink(`anesthesia.${n.kind}`, { missionId: n.missionId }),
      ...(n.sourceId ?? n.actorId ? { sourceId: (n.sourceId ?? n.actorId)! } : {}),
      ...(n.actorId ? { senderId: n.actorId } : {}),
      pushData: { type: noticePushType(`anesthesia.${n.kind}`), kind: n.kind, missionId: n.missionId ?? "org" },
    });
    return result.totalCount;
  } catch (error) {
    console.error(`[anesthesia][notice ${n.kind}] failed:`, errorSummary(error));
    return 0;
  }
}

const HOUR_MS = 60 * 60_000;

/**
 * A lead changed the drug list or a template: admins get one in-app notice, at most one per
 * person and list in an hour (plan D23). An admin's own change sends nothing. The hour is
 * counted from the last such notice, which is found by its sender and its sentence.
 */
export async function tellAdminsOfListChange(
  list: "drug_list" | "case_templates",
  by: { id: string; name: string },
  now: Date = new Date(),
): Promise<number> {
  try {
    // The two lists cannot be saved on a demo; should that ever change, a notice about no
    // patient must not reach every visitor's admins.
    if (await isDemo()) return 0;
    const message = round2NoticeText.listChanged(by.name, list);
    const [recent] = await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(
        and(
          eq(notifications.sourceId, by.id),
          eq(notifications.message, message),
          gt(notifications.createdAt, new Date(now.getTime() - HOUR_MS)),
        ),
      )
      .limit(1);
    if (recent) return 0;
    const result = await notificationService.sendToAdmins({
      type: "system_notification",
      notice: "anesthesia.list_changed",
      title: ROUND2_NOTICE_TITLES.list_changed,
      message,
      sourceId: by.id,
      // Where the History of the two lists is: the admin's anesthesia settings.
      redirectTo: noticeLink("anesthesia.list_changed"),
      excludeUserIds: [by.id],
    });
    return result.totalCount;
  } catch (error) {
    console.error("[anesthesia][notice list_changed] failed:", errorSummary(error));
    return 0;
  }
}

/** A "now" request that could be told to nobody: admins get one notice (plan, edge cases). */
export async function tellAdminsNobodyWasTold(n: {
  askerId: string;
  askerName: string;
  initials: string;
  missionName: string;
  /** The mission, for the push data its siblings carry (null: the organization). */
  missionId?: string | null;
  patientId: string;
  requestId: string;
}): Promise<number> {
  try {
    const result = await notificationService.sendToAdmins({
      type: "patient_update",
      category: CASE_LIST_CATEGORY,
      notice: "anesthesia.request_nobody_told",
      title: ROUND2_NOTICE_TITLES.request_nobody_told,
      message: round2NoticeText.requestNobodyTold(n.askerName, n.initials, n.missionName),
      // About a patient: on a demo the service keeps it to the accounts of the patient's space.
      patientId: n.patientId,
      sourceId: n.requestId,
      redirectTo: noticeLink("anesthesia.request_nobody_told"),
      excludeUserIds: [n.askerId],
      // A case-list push like every other request notice, so a tap opens My cases.
      pushData: {
        type: noticePushType("anesthesia.request_nobody_told"),
        kind: "request_nobody_told",
        missionId: n.missionId ?? "org",
      },
    });
    return result.totalCount;
  } catch (error) {
    console.error("[anesthesia][notice request_nobody_told] failed:", errorSummary(error));
    return 0;
  }
}
