// apps/web/lib/demo/notificationSpace.ts
//
// Demo servers only (docs/features/demo-per-visitor.md, step B): who is told about a patient.
// Each visitor has their own copy of the made-up patients (a space, lib/demo/spaces.ts). A
// notification about a patient names the patient and links to the chart, so it goes only to
// the accounts of the patient's own space: the visitor's accounts for a patient of a
// visitor's space, the accounts without a space (the seeded staff, the reviewer) for a patient
// without one. One visitor's data never meets another's, and a seeded account never holds a
// notification about a visitor's patient (every new visitor starts from the seeded accounts'
// notifications, lib/demo/visitors.ts).
//
// lib/NotificationService.ts asks this in `send`, the one place every notification it writes
// goes through, whoever picked the recipients (an account type, a specialty, the admins, a
// list of ids).
//
// On a server that is not a demo this answers the same list at once and reads nothing.

import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db/connection";
import { patients, users } from "@/db/schema";
import { isDemo } from "./config";

/**
 * The recipients who may be told about this patient: on a demo, those whose space is the
 * patient's; on any other server, and for a notification about no patient, everyone given.
 * The order is kept. A patient that is not found changes nothing here (the caller fails or
 * not as it did before).
 */
export async function recipientsInPatientsSpace(
  recipientIds: readonly string[],
  patientId: string | null | undefined,
): Promise<string[]> {
  if (!patientId || recipientIds.length === 0 || !(await isDemo())) return [...recipientIds];
  const [patient] = await db
    .select({ space: patients.demoSpace })
    .from(patients)
    .where(eq(patients.id, patientId))
    .limit(1);
  if (!patient) return [...recipientIds];
  const there = await db
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        inArray(users.id, [...new Set(recipientIds)]),
        patient.space ? eq(users.demoSpace, patient.space) : isNull(users.demoSpace),
      ),
    );
  const keep = new Set(there.map((u) => u.id));
  return recipientIds.filter((id) => keep.has(id));
}
