// apps/web/lib/notifications/patientMessageNotices.ts
// When a patient writes in on Telegram, tell their care team outside the app
// (Phase 2B in docs/features/staff-bot-plan.md). Channel-neutral: Apple push
// and the staff bot alike, through deliverExternal.
//
// Noise control: one notice per thread per person, until they open the thread
// on the web or reply. The app reads threads through offline sync without
// telling the server, so a person may be told again after an hour regardless.
//
// No row in `notifications`: the thread's unread count is the in-app signal,
// and a bell entry per patient message would flood it.
import { noticeLink, noticePushType } from "@firstline/shared/notifications";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { patientMessageNotices, patients } from "@/db/schema";
import { deliverExternal } from "@/lib/delivery";
import { getCareTeamRecipients } from "@/lib/server/careTeamRecipients";
import { findOnlyTriageStaffIds } from "@/utils/findTriageStaff";

/** After this long a person can be told about the same thread again. */
export const PATIENT_MESSAGE_RENOTIFY_AFTER_MINUTES = 60;

export interface PatientMessageEvent {
  chatId: string;
  patientId: string | null;
  messageId: string;
  /** text | image | video | audio | file … */
  type: string;
  text: string;
}

/** Short, fixed text for media; a trimmed preview for text. */
export function patientMessagePreview(type: string, text: string): string {
  switch (type) {
    case "image":
    case "photo":
      return "Sent a photo";
    case "video":
      return "Sent a video";
    case "audio":
    case "voice":
      return "Sent a voice message";
    case "file":
      return "Sent a file";
  }
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return "Sent a message";
  return clean.length > 100 ? `${clean.slice(0, 97)}…` : clean;
}

/** Who to tell: the care team, or Triage staff when there is none yet. */
async function recipientsFor(patientId: string | null): Promise<string[]> {
  const team = patientId ? await getCareTeamRecipients(patientId, null) : [];
  return team.length > 0 ? team : await findOnlyTriageStaffIds();
}

/**
 * Of `userIds`, the ones not told about this chat recently. Records the
 * notice for them in the same statement, so two messages arriving together
 * can't both notify.
 */
async function claimNotices(chatId: string, userIds: string[]): Promise<string[]> {
  if (userIds.length === 0) return [];
  const rows = await db
    .insert(patientMessageNotices)
    .values(userIds.map((userId) => ({ chatId, userId })))
    .onConflictDoUpdate({
      target: [patientMessageNotices.chatId, patientMessageNotices.userId],
      set: { notifiedAt: sql`now()` },
      setWhere: sql`${patientMessageNotices.notifiedAt} < now() - make_interval(mins => ${PATIENT_MESSAGE_RENOTIFY_AFTER_MINUTES})`,
    })
    .returning({ userId: patientMessageNotices.userId });
  return rows.map((r) => r.userId);
}

/** A staff member opened or answered the thread: the next message notifies them again. */
export async function clearPatientMessageNotice(chatId: string, userId: string): Promise<void> {
  try {
    await db
      .delete(patientMessageNotices)
      .where(
        and(eq(patientMessageNotices.chatId, chatId), eq(patientMessageNotices.userId, userId)),
      );
  } catch (error) {
    console.error("[patient-message-notices] clear failed:", error);
  }
}

/** Never throws: notifying must not fail saving the patient's message. */
export async function notifyPatientMessage(event: PatientMessageEvent): Promise<void> {
  try {
    const recipients = await claimNotices(event.chatId, await recipientsFor(event.patientId));
    if (recipients.length === 0) return;

    let name: string | null = null;
    if (event.patientId) {
      const [p] = await db
        .select({ firstName: patients.firstName, lastName: patients.lastName })
        .from(patients)
        .where(eq(patients.id, event.patientId))
        .limit(1);
      name = [p?.firstName, p?.lastName].filter(Boolean).join(" ").trim() || null;
    }

    await deliverExternal({
      userIds: recipients,
      // Name and preview reach Apple push and Telegram only at the "full"
      // detail level (pushNoticeContent / renderStaffBotNotice, default minimal).
      title: name ?? "New patient message",
      body: patientMessagePreview(event.type, event.text),
      data: { type: noticePushType("patient.telegram_message"), patientId: event.patientId ?? undefined },
      category: "patient_message",
      kind: "patient_message",
      dedupeScope: `pmsg:${event.messageId}`,
      collapseKey: `thread:${event.chatId}`,
      targetPath: noticeLink("patient.telegram_message", { patientId: event.patientId }),
    });
  } catch (error) {
    console.error("[patient-message-notices] notify failed:", error);
  }
}
