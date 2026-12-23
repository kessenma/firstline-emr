// apps/web/lib/portal/editWrites.ts
//
// The patient's own changes to their chart from the portal
// (docs/features/patient-portal/phases/9-patient-edits.md). Every write goes through the shared
// write helpers staff use, with the patient as the actor (lib/patient/chartChanges.ts →
// patientActor("portal")), so each real change lands in `chart_changes` in the same transaction
// and the staff chart shows "From patient" and History:
//
//   details   → applyPatientDetails (lib/patient/patientDetails.ts)
//   add       → createListItems, source `patient` (lib/clinical/listItems.ts)
//   change    → updateListItem
//
// Every function takes the portal session and works on that session's patient only: no id a
// request names reaches a query without the session's patient id beside it, and a new item's
// id is made by the database. Removing an allergy writes nothing to the chart: it becomes a
// message from the patient to the care team (R2-Q1) through the portal's message store.
// The care team gets one in-app notice per patient per 10 minutes of edits (no values in it).
//
// The rules (what may change, the texts) are pure, in ./edits.

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { getPool } from "@/db/connection";
import { patients } from "@/db/schema";
import type { ListItemRow } from "@firstline/shared/clinical";
import {
  ClinicalListError,
  createListItems,
  getListItem,
  updateListItem,
} from "@/lib/clinical/listItems";
import { errorSummary } from "@/lib/errorSummary";
import { notificationService } from "@/lib/NotificationService";
import { patientActor, sameRecordedValue } from "@/lib/patient/chartChanges";
import { applyPatientDetails, diffPatientDetails, type PatientColumns } from "@/lib/patient/patientDetails";
import { getCareTeamRecipients } from "@/lib/server/careTeamRecipients";
import { findOnlyTriageStaffIds } from "@/utils/findTriageStaff";
import { portalLanguageOf } from "./documents";
import {
  EDIT_NOTICE_SUFFIX,
  areaOfKind,
  calendarDay,
  editNoticeText,
  mergePhone,
  noticeDue,
  patientInitials,
  planItemChange,
  removalRequestClientId,
  removalRequestText,
  type DetailChanges,
  type EditArea,
  type ItemProblem,
  type ItemUpdate,
  type NewItem,
} from "./edits";
import { savePatientMessage } from "./messages/store";
import type { PortalSession } from "./session/read";
import { isUuid } from "./session/tokens";

const PORTAL_PATIENT = patientActor("portal");

// ── Telling the care team ────────────────────────────────────────────────────────────────────

/** Edits of one patient wait for each other here, so a burst checks the last notice in turn. */
const noticeQueue = new Map<string, Promise<unknown>>();

async function lastEditNoticeAt(patientId: string): Promise<Date | null> {
  const { rows } = await getPool().query<{ at: Date | null }>(
    `select max(created_at) as at from notifications
      where patient_id = $1 and type = 'patient_update' and message like $2`,
    [patientId, `% ${EDIT_NOTICE_SUFFIX}`],
  );
  return rows[0]?.at ?? null;
}

async function sendEditNotice(patientId: string, area: EditArea, now: Date): Promise<boolean> {
  if (!noticeDue(await lastEditNoticeAt(patientId), now)) return false;
  const [p] = await db
    .select({ firstName: patients.firstName, lastName: patients.lastName })
    .from(patients)
    .where(eq(patients.id, patientId))
    .limit(1);
  if (!p) return false;
  const team = await getCareTeamRecipients(patientId, null);
  const recipients = team.length > 0 ? team : await findOnlyTriageStaffIds();
  const result = await notificationService.send({
    type: "patient_update",
    category: "patient_action",
    message: editNoticeText(patientInitials(p.firstName, p.lastName), area),
    recipientIds: recipients,
    patientId,
    redirectTo: `/patient/${patientId}`,
    // Nobody on the staff caused it: the staff bot names no colleague.
    senderId: null,
  });
  return result.totalCount > 0;
}

/**
 * Tells the care team that the patient changed `area`, unless an edit notice for this patient
 * went out in the last 10 minutes. Never throws: the edit is already saved. Resolves to whether
 * a notice was sent.
 */
export async function tellCareTeamAboutEdit(patientId: string, area: EditArea, now: Date = new Date()): Promise<boolean> {
  const before = noticeQueue.get(patientId) ?? Promise.resolve();
  const mine = before
    .catch(() => undefined)
    .then(() => sendEditNotice(patientId, area, now))
    .catch((error) => {
      console.error("[portal edits] Could not tell the care team:", errorSummary(error));
      return false;
    });
  noticeQueue.set(patientId, mine);
  try {
    return await mine;
  } finally {
    if (noticeQueue.get(patientId) === mine) noticeQueue.delete(patientId);
  }
}

// ── Details ──────────────────────────────────────────────────────────────────────────────────

/**
 * Writes the patient's own details (only fields of `PATIENT_EDITABLE_DETAILS`, already checked
 * with `parseDetailsUpdate`). Null when the patient is gone; `changed` false when every value
 * was already the stored one (nothing written, nothing recorded, nobody told).
 */
export async function savePortalDetails(
  session: Pick<PortalSession, "patientId">,
  changes: DetailChanges,
): Promise<{ changed: boolean } | null> {
  const result = await db.transaction(async (tx) => {
    const [before] = await tx.select().from(patients).where(eq(patients.id, session.patientId)).for("update").limit(1);
    if (!before) return null;
    const columns: PatientColumns = {};
    if (changes.phone !== undefined) columns.phone = mergePhone(before.phone, changes.phone) as PatientColumns["phone"];
    if (changes.email !== undefined) columns.email = changes.email;
    if (changes.city !== undefined) columns.city = changes.city;
    if (changes.country !== undefined) columns.country = changes.country;
    if (changes.occupation !== undefined) columns.occupation = changes.occupation;
    // The phone is compared as the whole stored object (other keys kept next to code and number).
    const changed = diffPatientDetails(before, { ...before, ...columns }).length > 0;
    if (!changed) return { changed: false };
    const written = await applyPatientDetails(tx, session.patientId, { ...columns, updatedAt: new Date() }, PORTAL_PATIENT);
    return written.length > 0 ? { changed: true } : null;
  });
  if (result?.changed) await tellCareTeamAboutEdit(session.patientId, "details");
  return result;
}

// ── Allergies and medicines ──────────────────────────────────────────────────────────────────

/** Adds an allergy or a medicine the patient wrote (source `patient`). Null when the patient is gone. */
export async function addPortalItem(session: Pick<PortalSession, "patientId">, item: NewItem): Promise<ListItemRow | null> {
  let rows: ListItemRow[];
  try {
    rows = await createListItems(db, session.patientId, [item], { source: "patient", user: null, actor: PORTAL_PATIENT });
  } catch (error) {
    if (error instanceof ClinicalListError && error.code === "patient_not_found") return null;
    throw error;
  }
  const row = rows[0] ?? null;
  if (row) await tellCareTeamAboutEdit(session.patientId, areaOfKind(item.kind));
  return row;
}

export type ItemChangeResult =
  | { kind: "not_found" }
  | { kind: "refused"; problems: Record<string, ItemProblem> }
  | { kind: "updated"; row: ListItemRow }
  | { kind: "requested" };

const CHANGED_FIELDS = ["text", "reaction", "doseText", "status", "endDate"] as const;

/**
 * A patient's change to one of their allergies or medicines. Another patient's item, a problem,
 * an inactive item or "no known allergies" are `not_found`, the same answer as an unknown id.
 * Removing an allergy sends the care team a message instead (`requested`); the item stays.
 */
export async function changePortalItem(
  session: PortalSession,
  itemId: string,
  update: ItemUpdate,
  now: Date = new Date(),
): Promise<ItemChangeResult> {
  if (!isUuid(itemId)) return { kind: "not_found" };
  const before = await getListItem(db, session.patientId, itemId);
  const plan = planItemChange(before, update, calendarDay(now));
  if (plan.kind === "not_found" || !before) return { kind: "not_found" };
  if (plan.kind === "refused") return plan;
  if (plan.kind === "removal_request") {
    const language = await portalLanguageOf(session);
    const message = await savePatientMessage(session, removalRequestClientId(before.id, now), {
      type: "text",
      text: removalRequestText(before.text, language),
    });
    return message ? { kind: "requested" } : { kind: "not_found" };
  }
  const row = await updateListItem(db, session.patientId, itemId, plan.changes, PORTAL_PATIENT);
  if (!row) return { kind: "not_found" };
  const changed = CHANGED_FIELDS.some(
    (field) => plan.changes[field] !== undefined && !sameRecordedValue(before[field], row[field]),
  );
  if (changed) await tellCareTeamAboutEdit(session.patientId, areaOfKind(before.kind as NewItem["kind"]));
  return { kind: "updated", row };
}
