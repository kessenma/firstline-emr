// apps/web/lib/portal/language.ts
//
// The portal's language switch (D15; README → Switching language). "Just for now" keeps the
// language on this sign-in only (`portal_sessions.language`); "from now on" writes
// `patients.language` through applyPatientDetails, so the chart change record names the patient
// (actor patient, via portal), and clears this sign-in's own choice. The bot's texts follow
// `patients.language` only.

import { db } from "@/db";
import { getPool } from "@/db/connection";
import { applyPatientDetails } from "@/lib/patient/patientDetails";
import { patientActor } from "@/lib/patient/chartChanges";
import type { PatientLanguage } from "@firstline/shared/org";

export type LanguageScope = "session" | "profile";

/** The new `portal_sessions.language` of this sign-in after the switch (null: follow the record). */
export async function switchPortalLanguage(input: {
  patientId: string;
  sessionId: string;
  language: PatientLanguage;
  scope: LanguageScope;
}): Promise<{ sessionLanguage: PatientLanguage | null } | null> {
  if (input.scope === "profile") {
    const written = await db.transaction((tx) =>
      applyPatientDetails(
        tx,
        input.patientId,
        { language: input.language, updatedAt: new Date() },
        patientActor("portal"),
      ),
    );
    if (written.length === 0) return null;
  }
  const sessionLanguage = input.scope === "session" ? input.language : null;
  await getPool().query(`update portal_sessions set language = $2 where id = $1`, [
    input.sessionId,
    sessionLanguage,
  ]);
  return { sessionLanguage };
}
